import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Real MongoDB: coupon uses and stock are taken with atomic updates, which
// only a real database can prove under concurrent requests.
type App = Parameters<typeof request>[0];
let app: App;
let CouponModel: typeof import("../src/models/coupon.model").CouponModel;
let ProductModel: typeof import("../src/models/product.model").ProductModel;
let OrderModel: typeof import("../src/models/order.model").OrderModel;
let CategoryModel: typeof import("../src/models/category.model").CategoryModel;
let KitModel: typeof import("../src/models/kit.model").KitModel;
let UserModel: typeof import("../src/models/user.model").UserModel;
let USER_ROLE: typeof import("../src/models/user.model").USER_ROLE;
let signAccessToken: typeof import("../src/utils/token").signAccessToken;
let memoryServer: { stop: () => Promise<boolean> } | undefined;

let sessions: Record<"admin" | "client" | "other", string>;
let clientId: string;
let taladro: string;
let bateria: string;
let taladroUsd: string;

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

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

async function coupon(over: Record<string, unknown> = {}) {
	return await CouponModel.create({
		name: "VERANO10",
		discountType: "percentage",
		value: 10,
		active: true,
		uses: 5,
		expiration: inDays(10),
		...over,
	});
}

const order = (body: object, cookie = sessions.client) =>
	request(app).post("/api/orders").set("Cookie", cookie).send(body);

const stockOf = async (id: string) => (await ProductModel.findById(id))?.stock;
const usesOf = async (code = "VERANO10") => (await CouponModel.findOne({ name: code }))?.usedCount;

beforeAll(async () => {
	process.env.JWT_SECRET = "test-secret";
	process.env.JWT_EXPIRES_IN = "1h";
	process.env.KIT_RATE_LIMIT_MAX = "1000";
	if (process.env.TEST_MONGO_URI) {
		process.env.MONGO_URI = process.env.TEST_MONGO_URI;
	} else {
		const { MongoMemoryServer } = await import("mongodb-memory-server");
		const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
		memoryServer = server;
		process.env.MONGO_URI = server.getUri("order-coupon-tests");
	}
	({ CouponModel } = await import("../src/models/coupon.model"));
	({ ProductModel } = await import("../src/models/product.model"));
	({ OrderModel } = await import("../src/models/order.model"));
	({ CategoryModel } = await import("../src/models/category.model"));
	({ KitModel } = await import("../src/models/kit.model"));
	({ UserModel, USER_ROLE } = await import("../src/models/user.model"));
	({ signAccessToken } = await import("../src/utils/token"));
	app = (await import("../src/app")).default;

	await mongoose.connect(process.env.MONGO_URI);
	await mongoose.connection.dropDatabase();
	await CouponModel.syncIndexes();
	await UserModel.syncIndexes();

	const admin = await createUser(USER_ROLE.ADMIN, "admin@test.com");
	const client = await createUser(USER_ROLE.CLIENT, "client@test.com");
	const other = await createUser(USER_ROLE.CLIENT, "other@test.com");
	sessions = { admin: admin.cookie, client: client.cookie, other: other.cookie };
	clientId = client.id;
}, 120_000);

beforeEach(async () => {
	await Promise.all([
		CouponModel.deleteMany({}),
		ProductModel.deleteMany({}),
		OrderModel.deleteMany({}),
		CategoryModel.deleteMany({}),
		KitModel.deleteMany({}),
	]);
	const base = {
		description: "Producto de prueba",
		active: true,
		category_id: new Types.ObjectId(),
		createdBy_id: new Types.ObjectId(),
	};
	taladro = String((await ProductModel.create({ ...base, name: "Taladro", price: 1000, stock: 10 }))._id);
	bateria = String((await ProductModel.create({ ...base, name: "Batería", price: 500, stock: 1 }))._id);
	taladroUsd = String(
		(await ProductModel.create({ ...base, name: "Taladro USD", price: 50, currency: "USD", stock: 10 }))._id,
	);
});

afterAll(async () => {
	await mongoose.disconnect();
	await memoryServer?.stop();
});

describe("POST /api/orders with a coupon", () => {
	it("saves the coupon, the subtotal, the discount and the total, and counts one use", async () => {
		await coupon();
		const res = await order({ items: [{ product_id: taladro, quantity: 2 }], coupon: " verano10 " });

		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({ coupon: "VERANO10", subtotal: 2000, discount: 200, total: 1800 });
		expect(await usesOf()).toBe(1);
		expect(await stockOf(taladro)).toBe(8);
	});

	it("works the same without a coupon (discount 0)", async () => {
		const res = await order({ items: [{ product_id: taladro, quantity: 1 }] });
		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({ subtotal: 1000, discount: 0, total: 1000 });
		expect(res.body.coupon).toBeUndefined();
	});

	it("never trusts amounts sent by the frontend", async () => {
		await coupon();
		const res = await order({
			items: [{ product_id: taladro, quantity: 1 }],
			coupon: "VERANO10",
			discount: 999,
			total: 1,
		});
		expect(res.body).toMatchObject({ subtotal: 1000, discount: 100, total: 900 });
	});

	it("caps a fixed discount at the subtotal", async () => {
		await coupon({ name: "FIJO", discountType: "fixed", value: 5000 });
		const res = await order({ items: [{ product_id: taladro, quantity: 1 }], coupon: "FIJO" });
		expect(res.body).toMatchObject({ subtotal: 1000, discount: 1000, total: 0 });
	});

	it("rejects invalid coupons clearly and keeps the stock and the uses untouched", async () => {
		await coupon({ name: "VENCIDO", expiration: new Date(Date.now() - 1000) });
		await coupon({ name: "AGOTADO", uses: 1, usedCount: 1 });
		await coupon({ name: "OFF", active: false });
		await coupon({ name: "MINIMO", minAmount: 50_000 });
		await coupon({ name: "AJENO", userId: new Types.ObjectId() });

		const cases: [string, string][] = [
			["NOEXISTE", "El cupón no existe"],
			["VENCIDO", "El cupón está vencido"],
			["AGOTADO", "El cupón alcanzó su límite de usos"],
			["OFF", "El cupón no está activo"],
			["MINIMO", "La compra no alcanza el monto mínimo del cupón"],
			["AJENO", "El cupón no existe"],
		];
		for (const [code, message] of cases) {
			const res = await order({ items: [{ product_id: taladro, quantity: 1 }], coupon: code });
			expect(res.status, code).toBe(400);
			expect(res.body.errors[0]).toEqual({ field: "coupon", message });
		}
		expect(await OrderModel.countDocuments()).toBe(0);
		expect(await stockOf(taladro)).toBe(10);
	});

	it("rejects a malformed coupon code before touching anything", async () => {
		const res = await order({ items: [{ product_id: taladro, quantity: 1 }], coupon: 123 });
		expect(res.status).toBe(400);
		expect(res.body.errors[0].field).toBe("coupon");
	});

	it("applies the coupon to a kit with the same numbers as /api/coupons/validate", async () => {
		await coupon();
		const sub = await CategoryModel.create({ name: "Sub", parent_id: new Types.ObjectId() });
		await ProductModel.updateMany({}, { subcategory_id: sub._id });
		const kit = await KitModel.create({
			name: "Kit",
			compatibility: { requiredSubcategoryIds: [sub._id] },
		});
		const kits = [
			{
				kit_id: String(kit._id),
				quantity: 2,
				components: [{ product_id: taladro, quantity: 1 }],
			},
		];

		const preview = await request(app)
			.post("/api/coupons/validate")
			.set("Cookie", sessions.client)
			.send({ code: "VERANO10", kits: [{ quantity: 2, components: kits[0]!.components }] });
		const res = await order({ kits, coupon: "VERANO10" });

		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({
			subtotal: preview.body.subtotal,
			discount: preview.body.discount,
			total: preview.body.total,
		});
		expect(res.body.total).toBe(1800);
	});

	it("gives the use back when the order is cancelled", async () => {
		await coupon();
		const created = await order({ items: [{ product_id: taladro, quantity: 1 }], coupon: "VERANO10" });
		expect(await usesOf()).toBe(1);

		const cancelled = await request(app)
			.patch(`/api/orders/${created.body._id}/status`)
			.set("Cookie", sessions.admin)
			.send({ status: "CANCELLED" });
		expect(cancelled.status).toBe(200);
		expect(await usesOf()).toBe(0);
	});
});

describe("Concurrency", () => {
	it("lets only one of many simultaneous orders take the last coupon use", async () => {
		await coupon({ uses: 1 });
		const results = await Promise.all(
			Array.from({ length: 6 }, () => order({ items: [{ product_id: taladro, quantity: 1 }], coupon: "VERANO10" })),
		);

		const created = results.filter((res) => res.status === 201);
		const rejected = results.filter((res) => res.status === 400);
		expect(created).toHaveLength(1);
		expect(rejected).toHaveLength(5);
		expect(await usesOf()).toBe(1);
		// The rejected orders gave their stock back.
		expect(await stockOf(taladro)).toBe(9);
		expect(await OrderModel.countDocuments({ coupon: "VERANO10" })).toBe(1);
	});

	it("gives back the other products' stock when one runs out during the order", async () => {
		const results = await Promise.all(
			Array.from({ length: 4 }, () =>
				order({
					items: [
						{ product_id: taladro, quantity: 1 },
						{ product_id: bateria, quantity: 1 },
					],
				}),
			),
		);

		expect(results.filter((res) => res.status === 201)).toHaveLength(1);
		expect(await stockOf(bateria)).toBe(0);
		// Only the successful order keeps a drill.
		expect(await stockOf(taladro)).toBe(9);
	});
});

describe("Other order errors keep working", () => {
	it("still rejects mixed currencies and missing stock with clear messages", async () => {
		const mixed = await order({
			items: [
				{ product_id: taladro, quantity: 1 },
				{ product_id: taladroUsd, quantity: 1 },
			],
		});
		expect(mixed.status).toBe(400);
		expect(mixed.body.message).toBe("Todos los productos deben tener la misma moneda");

		const noStock = await order({ items: [{ product_id: bateria, quantity: 5 }] });
		expect(noStock.status).toBe(400);
		expect(noStock.body.message).toBe("Stock insuficiente");
		expect(await stockOf(bateria)).toBe(1);
	});

	it("only shows the order to its owner", async () => {
		const created = await order({ items: [{ product_id: taladro, quantity: 1 }] });
		expect(created.body.user_id).toBe(clientId);
		const other = await request(app).get(`/api/orders/${created.body._id}`).set("Cookie", sessions.other);
		expect(other.status).toBe(403);
	});
});
