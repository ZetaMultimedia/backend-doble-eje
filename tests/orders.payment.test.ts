import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Real MongoDB: the payment review and the cancellation use atomic updates,
// which only a real database can prove under concurrent requests.
type App = Parameters<typeof request>[0];
let app: App;
let CouponModel: typeof import("../src/models/coupon.model").CouponModel;
let ProductModel: typeof import("../src/models/product.model").ProductModel;
let OrderModel: typeof import("../src/models/order.model").OrderModel;
let UserModel: typeof import("../src/models/user.model").UserModel;
let USER_ROLE: typeof import("../src/models/user.model").USER_ROLE;
let signAccessToken: typeof import("../src/utils/token").signAccessToken;
let memoryServer: { stop: () => Promise<boolean> } | undefined;

let sessions: Record<"admin" | "client" | "other", string>;
let adminId: string;
let clientId: string;
let taladro: string;

async function createUser(role: string, email: string) {
	const user = await UserModel.create({
		firstName: "Test",
		lastName: "User",
		email,
		passwordHash: "hash",
		role,
		isActive: true,
	});
	const { token } = signAccessToken({ id: String(user._id), role: role as never });
	return { cookie: `access_token=${token}`, id: String(user._id) };
}

const order = (body: object, cookie = sessions.client) =>
	request(app).post("/api/orders").set("Cookie", cookie).send(body);

const review = (id: string, body: object, cookie = sessions.admin) =>
	request(app).patch(`/api/orders/${id}/payment`).set("Cookie", cookie).send(body);

const setStatus = (id: string, status: string) =>
	request(app).patch(`/api/orders/${id}/status`).set("Cookie", sessions.admin).send({ status });

const stockOf = async (id: string) => (await ProductModel.findById(id))?.stock;

async function newOrder(body: object = {}) {
	const res = await order({ items: [{ product_id: taladro, quantity: 2 }], ...body });
	expect(res.status).toBe(201);
	return res.body as { _id: string; payment_method: string; payment_status: string };
}

beforeAll(async () => {
	process.env.JWT_SECRET = "test-secret";
	process.env.JWT_EXPIRES_IN = "1h";
	if (process.env.TEST_MONGO_URI) {
		process.env.MONGO_URI = process.env.TEST_MONGO_URI;
	} else {
		const { MongoMemoryServer } = await import("mongodb-memory-server");
		const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
		memoryServer = server;
		process.env.MONGO_URI = server.getUri("order-payment-tests");
	}
	({ CouponModel } = await import("../src/models/coupon.model"));
	({ ProductModel } = await import("../src/models/product.model"));
	({ OrderModel } = await import("../src/models/order.model"));
	({ UserModel, USER_ROLE } = await import("../src/models/user.model"));
	({ signAccessToken } = await import("../src/utils/token"));
	app = (await import("../src/app")).default;

	await mongoose.connect(process.env.MONGO_URI);
	await mongoose.connection.dropDatabase();
	await Promise.all([CouponModel.syncIndexes(), UserModel.syncIndexes()]);

	const admin = await createUser(USER_ROLE.ADMIN, "admin@test.com");
	const client = await createUser(USER_ROLE.CLIENT, "client@test.com");
	const other = await createUser(USER_ROLE.CLIENT, "other@test.com");
	sessions = { admin: admin.cookie, client: client.cookie, other: other.cookie };
	adminId = admin.id;
	clientId = client.id;
}, 120_000);

beforeEach(async () => {
	await Promise.all([CouponModel.deleteMany({}), ProductModel.deleteMany({}), OrderModel.deleteMany({})]);
	const product = await ProductModel.create({
		name: "Taladro",
		description: "Producto de prueba",
		price: 1000,
		stock: 10,
		active: true,
		category_id: new Types.ObjectId(),
		createdBy_id: new Types.ObjectId(),
	});
	taladro = String(product._id);
});

afterAll(async () => {
	await mongoose.disconnect();
	await memoryServer?.stop();
});

describe("POST /api/orders payment method", () => {
	it("defaults to a pending cash payment", async () => {
		const created = await newOrder();
		expect(created).toMatchObject({ payment_method: "CASH", payment_status: "PENDING", status: "PENDING" });
		expect(created).not.toHaveProperty("cash_payment");
		expect(created).not.toHaveProperty("mercadopago_payment_id");
	});

	it("accepts a direct transfer", async () => {
		const created = await newOrder({ payment_method: "DIRECT_WIRE" });
		expect(created).toMatchObject({ payment_method: "DIRECT_WIRE", payment_status: "PENDING" });
	});

	it("rejects an unknown method and never lets the client set the payment status", async () => {
		const bad = await order({ items: [{ product_id: taladro, quantity: 1 }], payment_method: "MERCADOPAGO" });
		expect(bad.status).toBe(400);
		expect(bad.body.errors[0].field).toBe("payment_method");

		const sneaky = await newOrder({ payment_status: "APPROVED", status: "PAID" });
		expect(sneaky).toMatchObject({ payment_status: "PENDING", status: "PENDING" });
	});

	it("lets an admin load a manual order with a method", async () => {
		const res = await request(app)
			.post("/api/orders/manual")
			.set("Cookie", sessions.admin)
			.send({ items: [{ product_id: taladro, quantity: 1 }], payment_method: "DIRECT_WIRE" });
		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({ payment_method: "DIRECT_WIRE", payment_status: "PENDING" });
	});
});

describe("PATCH /api/orders/:id/payment", () => {
	it("approves a cash payment without a receipt and marks the order as paid", async () => {
		const { _id } = await newOrder();
		const res = await review(_id, { status: "APPROVED" });

		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ status: "PAID", payment_status: "APPROVED" });
		expect(res.body.payment_history).toEqual([
			expect.objectContaining({ from: "PENDING", to: "APPROVED", by: adminId }),
		]);
		expect(res.body.history.at(-1)).toMatchObject({ from: "PENDING", to: "PAID", by: adminId });
	});

	it("rejects with a reason the customer can read, and can approve it later", async () => {
		const { _id } = await newOrder({ payment_method: "DIRECT_WIRE" });

		const noReason = await review(_id, { status: "REJECTED" });
		expect(noReason.status).toBe(400);
		expect(noReason.body.errors[0].field).toBe("reason");

		const rejected = await review(_id, { status: "REJECTED", reason: "  El monto no coincide  " });
		expect(rejected.status).toBe(200);
		expect(rejected.body).toMatchObject({
			status: "PENDING",
			payment_status: "REJECTED",
			payment_rejection_reason: "El monto no coincide",
		});

		const mine = await request(app).get(`/api/orders/${_id}`).set("Cookie", sessions.client);
		expect(mine.body.payment_rejection_reason).toBe("El monto no coincide");

		const approved = await review(_id, { status: "APPROVED" });
		expect(approved.status).toBe(200);
		expect(approved.body.payment_status).toBe("APPROVED");
		expect(approved.body).not.toHaveProperty("payment_rejection_reason");
		expect(approved.body.payment_history.map((event: { to: string }) => event.to)).toEqual(["REJECTED", "APPROVED"]);
	});

	it("moves a sent receipt to review", async () => {
		const { _id } = await newOrder({ payment_method: "DIRECT_WIRE" });
		// The receipt upload (53) will set this.
		await OrderModel.updateOne({ _id }, { payment_status: "RECEIPT_SENT" });

		const res = await review(_id, { status: "IN_REVIEW" });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ status: "PENDING", payment_status: "IN_REVIEW" });
	});

	it("never applies a decision twice", async () => {
		const { _id } = await newOrder();
		expect((await review(_id, { status: "APPROVED" })).status).toBe(200);

		const again = await review(_id, { status: "APPROVED" });
		expect(again.status).toBe(409);
		expect((await review(_id, { status: "REJECTED", reason: "Tarde" })).status).toBe(409);
		expect((await OrderModel.findById(_id))?.payment_history).toHaveLength(1);
	});

	it("only one of two simultaneous reviews wins", async () => {
		const { _id } = await newOrder();
		const results = await Promise.all([
			review(_id, { status: "APPROVED" }),
			review(_id, { status: "REJECTED", reason: "No llegó" }),
			review(_id, { status: "APPROVED" }),
		]);

		expect(results.filter((res) => res.status === 200)).toHaveLength(1);
		expect(results.filter((res) => res.status === 409)).toHaveLength(2);
		expect((await OrderModel.findById(_id))?.payment_history).toHaveLength(1);
	});

	it("doesn't review cancelled orders, IN_REVIEW without a receipt, or invalid statuses", async () => {
		const { _id } = await newOrder();
		expect((await review(_id, { status: "IN_REVIEW" })).status).toBe(409);
		expect((await review(_id, { status: "RECEIPT_SENT" })).status).toBe(400);
		expect((await review(_id, { status: "APPROVED", reason: "x".repeat(301) })).status).toBe(400);

		expect((await setStatus(_id, "CANCELLED")).status).toBe(200);
		expect((await review(_id, { status: "APPROVED" })).status).toBe(409);
	});

	it("is only for admins and answers 404 for unknown orders", async () => {
		const { _id } = await newOrder();
		expect((await review(_id, { status: "APPROVED" }, sessions.client)).status).toBe(403);
		expect((await request(app).patch(`/api/orders/${_id}/payment`).send({ status: "APPROVED" })).status).toBe(401);
		expect((await review(String(new Types.ObjectId()), { status: "APPROVED" })).status).toBe(404);
		expect((await review("no-es-un-id", { status: "APPROVED" })).status).toBe(404);
	});
});

describe("PATCH /api/orders/:id/status keeps the payment in sync", () => {
	it("PAID approves the payment", async () => {
		const { _id } = await newOrder();
		const res = await setStatus(_id, "PAID");
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ status: "PAID", payment_status: "APPROVED" });
		expect(res.body.payment_history[0]).toMatchObject({ from: "PENDING", to: "APPROVED" });
	});

	it("CANCELLED cancels the payment and gives the stock back once", async () => {
		const { _id } = await newOrder();
		expect(await stockOf(taladro)).toBe(8);

		const results = await Promise.all([setStatus(_id, "CANCELLED"), setStatus(_id, "CANCELLED")]);
		expect(results.map((res) => res.status).sort()).toEqual([200, 409]);

		const cancelled = await OrderModel.findById(_id);
		expect(cancelled).toMatchObject({ status: "CANCELLED", payment_status: "CANCELLED" });
		expect(await stockOf(taladro)).toBe(10);
	});

	it("cancelling a paid order also gives the stock back", async () => {
		const { _id } = await newOrder();
		await review(_id, { status: "APPROVED" });
		expect((await setStatus(_id, "CANCELLED")).status).toBe(200);
		expect(await stockOf(taladro)).toBe(10);
	});
});

describe("GET /api/orders/:id/tracking", () => {
	it("only lets the owner or an admin read a tracking summary", async () => {
		const { _id } = await newOrder();

		expect((await request(app).get(`/api/orders/${_id}/tracking`)).status).toBe(401);
		expect((await request(app).get(`/api/orders/${_id}/tracking`).set("Cookie", sessions.other)).status).toBe(403);
		expect((await request(app).get(`/api/orders/${_id}/tracking`).set("Cookie", sessions.admin)).status).toBe(200);

		const mine = await request(app).get(`/api/orders/${_id}/tracking`).set("Cookie", sessions.client);
		expect(mine.status).toBe(200);
		expect(mine.body).toMatchObject({ status: "PENDING_PAYMENT", delivery_address: null, delivery_zone: null });
		expect(mine.body).not.toHaveProperty("items");
		expect(mine.body).not.toHaveProperty("payment_history");

		expect((await request(app).get(`/api/orders/${String(new Types.ObjectId())}/tracking`).set("Cookie", sessions.client)).status).toBe(404);
	});

	it("returns the admin-loaded tracking status and delivery data", async () => {
		const { _id } = await newOrder();
		const paid = await setStatus(_id, "PAID");
		expect(paid.status).toBe(200);

		const preparing = await setStatus(_id, "PREPARING");
		expect(preparing.status).toBe(200);
		expect(preparing.body.status).toBe("PREPARING");

		const scheduled = await request(app)
			.patch(`/api/orders/${_id}/status`)
			.set("Cookie", sessions.admin)
			.send({
				status: "SCHEDULED",
				delivery_address: "Av. Principal 123",
				scheduled_delivery_date: "2026-12-21",
				scheduled_delivery_day: 1,
				delivery_zone_name: "Centro",
			});
		expect(scheduled.status).toBe(200);

		const mine = await request(app).get(`/api/orders/${_id}/tracking`).set("Cookie", sessions.client);
		expect(mine.status).toBe(200);
		expect(mine.body).toMatchObject({
			status: "SCHEDULED",
			delivery_address: "Av. Principal 123",
			scheduled_delivery_day: 1,
			delivery_zone: { id: null, name: "Centro" },
		});
		expect(mine.body.scheduled_delivery_date).toBeTruthy();
	});
});

describe("orders saved before payment_method existed", () => {
	it("still count as cash or transfer in the coupon impact and the metrics", async () => {
		await CouponModel.create({
			name: "VIEJO",
			discountType: "percentage",
			value: 10,
			active: true,
			uses: 5,
			expiration: new Date(Date.now() + 86_400_000),
		});
		const coupon = await CouponModel.findOne({ name: "VIEJO" });
		const base = { user_id: new Types.ObjectId(clientId), items: [], currency: "ARS", coupon: "VIEJO", status: "PAID" };
		// Raw inserts, like the documents already in the database.
		await OrderModel.collection.insertMany([
			{ ...base, total: 1000, cash_payment: true, createdAt: new Date() },
			{ ...base, total: 400, cash_payment: false, createdAt: new Date() },
		]);

		const impact = await request(app).get(`/api/coupons/${coupon!._id}/impact`).set("Cookie", sessions.admin);
		expect(impact.status).toBe(200);
		expect(impact.body.CASH).toMatchObject({ orders: 1, revenue: 1000 });
		expect(impact.body.DIRECT_WIRE).toMatchObject({ orders: 1, revenue: 400 });

		const cash = await request(app).get("/api/metrics/summary?method=CASH").set("Cookie", sessions.admin);
		expect(cash.status).toBe(200);
		expect(cash.body.sales[0]).toMatchObject({ orders: 1, revenue: 1000 });
		const wire = await request(app).get("/api/metrics/summary?method=DIRECT_WIRE").set("Cookie", sessions.admin);
		expect(wire.body.sales[0]).toMatchObject({ orders: 1, revenue: 400 });
	});
});
