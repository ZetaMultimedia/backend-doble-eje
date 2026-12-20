import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// MongoDB real en memoria: las agregaciones y $geoWithin no se pueden simular.
type App = Parameters<typeof request>[0];
let app: App;
let memoryServer: { stop: () => Promise<boolean> } | undefined;
let admin: string;
let client: string;
let clientId: string;
let zoneId: string;

const get = (path: string, cookie = admin) => request(app).get(`/api/metrics/${path}`).set("Cookie", cookie);

beforeAll(async () => {
	process.env.JWT_SECRET = "test-secret";
	process.env.JWT_EXPIRES_IN = "1h";
	if (process.env.TEST_MONGO_URI) {
		process.env.MONGO_URI = process.env.TEST_MONGO_URI;
	} else {
		const { MongoMemoryServer } = await import("mongodb-memory-server");
		const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
		memoryServer = server;
		process.env.MONGO_URI = server.getUri("metrics-tests");
	}
	const { OrderModel } = await import("../src/models/order.model");
	const { UserModel, USER_ROLE } = await import("../src/models/user.model");
	const { ZoneModel } = await import("../src/models/zone.model");
	const { DeliveryLocationModel } = await import("../src/models/destination.models");
	const { signAccessToken } = await import("../src/utils/token");
	app = (await import("../src/app")).default;

	await mongoose.connect(process.env.MONGO_URI);
	await mongoose.connection.dropDatabase();
	await Promise.all([ZoneModel.syncIndexes(), DeliveryLocationModel.syncIndexes()]);

	const createUser = async (role: (typeof USER_ROLE)[keyof typeof USER_ROLE], email: string) => {
		const user = await UserModel.create({ firstName: "Test", lastName: "User", email, passwordHash: "hash", role });
		const { token } = signAccessToken({ id: String(user._id), role });
		return { cookie: `access_token=${token}`, id: String(user._id) };
	};
	admin = (await createUser(USER_ROLE.ADMIN, "admin@test.com")).cookie;
	({ cookie: client, id: clientId } = await createUser(USER_ROLE.CLIENT, "client@test.com"));

	const productId = new mongoose.Types.ObjectId();
	const item = { product_id: productId, name: "Rueda", unit_price: 100, quantity: 2, subtotal: 200 };
	const base = { user_id: clientId, items: [item], total: 200, currency: "ARS", payment_method: "DIRECT_WIRE" };
	const [paid] = await OrderModel.create([
		{ ...base, status: "PAID", payment_status: "APPROVED", payment_method: "CASH", coupon: "VERANO" },
		{ ...base, status: "PAID", payment_status: "APPROVED", kits: [{ quantity: 1, currency: "ARS", total: 200, components: [item] }] },
		{ ...base, status: "PENDING", payment_status: "PENDING" },
		{ ...base, status: "CANCELLED", payment_status: "CANCELLED" },
	]);

	const zone = await ZoneModel.create({
		name: "Centro",
		area: { type: "Polygon", coordinates: [[[-65.3, -26.9], [-65.1, -26.9], [-65.1, -26.7], [-65.3, -26.7], [-65.3, -26.9]]] },
		deliveryDays: [1],
		areaKm2: 400,
	});
	zoneId = String(zone._id);
	await DeliveryLocationModel.create({
		user: clientId,
		order: paid!._id,
		location: { type: "Point", coordinates: [-65.2, -26.8] },
	});
}, 120_000);

afterAll(async () => {
	await mongoose.disconnect();
	await memoryServer?.stop();
});

describe("GET /api/metrics", () => {
	it("is restricted to admins", async () => {
		expect((await request(app).get("/api/metrics/summary")).status).toBe(401);
		expect((await get("summary", client)).status).toBe(403);
	});

	it("counts only confirmed payments as sales", async () => {
		const { body } = await get("summary");
		expect(body.sales).toEqual([{ currency: "ARS", orders: 2, revenue: 400, averageTicket: 200, units: 4 }]);
		expect(body.reservations).toEqual({ orders: 1, units: 2 });
		expect(body.payments).toHaveLength(4);
		expect(body.coupons).toEqual([{ code: "VERANO", paymentMethod: "CASH", currency: "ARS", orders: 1, revenue: 200, discount: 0 }]);
	});

	it("never turns a pending order into a sale through filters", async () => {
		const { body } = await get("summary?status=PENDING");
		expect(body.sales).toEqual([]);
	});
    it("does not count a sent receipt as a sale", async () => {
		const { OrderModel } = await import("../src/models/order.model");
		await OrderModel.collection.updateOne({ status: "PENDING" }, { $set: { payment_status: "RECEIPT_SENT" } });
		const { body } = await get("summary?status=RECEIPT_SENT");
		expect(body.payments).toMatchObject([{ paymentStatus: "RECEIPT_SENT", orders: 1 }]);
		expect(body.sales).toEqual([]);
	});

	it("filters by kit", async () => {
		const { body } = await get(`products?kit=${new mongoose.Types.ObjectId()}`);
		expect(body.kits).toEqual([]);
		expect(body.products).toEqual([]);
	});

	it("filters by method, zone and period", async () => {
		expect((await get("summary?method=CASH")).body.sales[0].revenue).toBe(200);
		expect((await get(`summary?zone=${zoneId}`)).body.sales[0].orders).toBe(1);
		expect((await get("summary?to=2000-01-01")).body.sales).toEqual([]);
	});

	it("reports zones, activity, customers, products and kits", async () => {
		const zones = (await get("zones")).body;
		expect(zones.zones[0]).toMatchObject({ name: "Centro", deliveries: 1 });
		expect(zones.unassigned[0].orders).toBe(1);
		expect((await get("activity")).body.days).toHaveLength(4);
		expect((await get("customers")).body.customers[0]).toMatchObject({ userId: clientId, revenue: 400 });
		const products = (await get("products")).body;
		expect(products.products[0]).toMatchObject({ units: 4, orders: 2 });
		expect(products.kits[0]).toMatchObject({ kitId: null, quantity: 1 });
		expect(products.kitComponents[0].units).toBe(2);
	});

	it("rejects invalid filters", async () => {
		expect((await get("summary?method=CARD")).status).toBe(400);
		expect((await get("summary?from=2026-12-10&to=2026-12-01")).status).toBe(400);
		expect((await get(`summary?zone=${new mongoose.Types.ObjectId()}`)).status).toBe(404);
	});
});