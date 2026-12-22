import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// MongoDB real en memoria (igual que zones y category): el canje de usos
// depende de operaciones atómicas que un mock no puede comprobar.
type App = Parameters<typeof request>[0];
let app: App;
let CouponModel: typeof import("../src/models/coupon.model").CouponModel;
let ProductModel: typeof import("../src/models/product.model").ProductModel;
let UserModel: typeof import("../src/models/user.model").UserModel;
let USER_ROLE: typeof import("../src/models/user.model").USER_ROLE;
let signAccessToken: typeof import("../src/utils/token").signAccessToken;
let memoryServer: { stop: () => Promise<boolean> } | undefined;
let sessions: Record<"admin" | "client", string>;
let clientId: string;
let productId: string;

const BASE = "/api/coupons";
const ADMIN_PASSWORD = "Admin123!";
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const validBody = (over: object = {}) => ({
	name: "verano10",
	discountType: "percentage",
	value: 10,
	expiration: inDays(10),
	uses: 5,
	...over,
});

async function createUser(role: string, email: string) {
	const user = await UserModel.create({
		firstName: "Test",
		lastName: "User",
		email,
		passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
		role,
		isActive: true,
	});
	const { token } = signAccessToken({ id: String(user._id), role: role as never });
	return { cookie: `access_token=${token}`, id: String(user._id) };
}

const create = (body: object, cookie = sessions.admin) => request(app).post(BASE).set("Cookie", cookie).send(body);
const validate = (code: string, quantity = 2, cookie = sessions.client) =>
	request(app).post(`${BASE}/validate`).set("Cookie", cookie).send({ code, items: [{ product_id: productId, quantity }] });

beforeAll(async () => {
	process.env.JWT_SECRET = "test-secret";
	process.env.JWT_EXPIRES_IN = "1h";
	if (process.env.TEST_MONGO_URI) {
		process.env.MONGO_URI = process.env.TEST_MONGO_URI;
	} else {
		const { MongoMemoryServer } = await import("mongodb-memory-server");
		const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
		memoryServer = server;
		process.env.MONGO_URI = server.getUri("coupon-tests");
	}
	({ CouponModel } = await import("../src/models/coupon.model"));
	({ ProductModel } = await import("../src/models/product.model"));
	({ UserModel, USER_ROLE } = await import("../src/models/user.model"));
	({ signAccessToken } = await import("../src/utils/token"));
	app = (await import("../src/app")).default;

	await mongoose.connect(process.env.MONGO_URI);
	await mongoose.connection.dropDatabase();
	await CouponModel.syncIndexes();
	const admin = await createUser(USER_ROLE.ADMIN, "admin@test.com");
	const client = await createUser(USER_ROLE.CLIENT, "client@test.com");
	sessions = { admin: admin.cookie, client: client.cookie };
	clientId = client.id;
	const product = await ProductModel.create({
		name: "Kit base",
		description: "Producto de prueba",
		price: 1000,
		stock: 20,
		// Products are created inactive by default; validate() only prices active ones.
		active: true,
		category_id: new mongoose.Types.ObjectId(),
		createdBy_id: new mongoose.Types.ObjectId(),
	});
	productId = String(product._id);
}, 120_000);

beforeEach(async () => {
	await CouponModel.deleteMany({});
});

afterAll(async () => {
	await mongoose.disconnect();
	await memoryServer?.stop();
});

describe("permisos", () => {
	it("un cliente recibe 403 y un visitante 401 en el panel", async () => {
		expect((await request(app).get(BASE).set("Cookie", sessions.client)).status).toBe(403);
		expect((await request(app).get(BASE)).status).toBe(401);
		expect((await create(validBody(), sessions.client)).status).toBe(403);
	});
});

describe("POST /api/coupons", () => {
	it("crea el cupón con el código en mayúsculas", async () => {
		const res = await create(validBody());
		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({ name: "VERANO10", value: 10, usedCount: 0, active: true });
	});

	it("rechaza un código repetido con 409", async () => {
		await create(validBody());
		expect((await create(validBody())).status).toBe(409);
	});

	it("rechaza porcentajes fuera de 0-100 y fechas incoherentes", async () => {
		expect((await create(validBody({ value: 150 }))).status).toBe(400);
		expect((await create(validBody({ value: 0 }))).status).toBe(400);
		expect((await create(validBody({ startsAt: inDays(20) }))).status).toBe(400);
	});

	it("acepta monto fijo mayor a 100", async () => {
		expect((await create(validBody({ discountType: "fixed", value: 5000 }))).status).toBe(201);
	});
});

describe("GET /api/coupons", () => {
	it("pagina el listado", async () => {
		await create(validBody({ name: "UNO" }));
		await create(validBody({ name: "DOS" }));
		const res = await request(app).get(BASE).query({ page: 1, limit: 1 }).set("Cookie", sessions.admin);
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ page: 1, limit: 1, total: 2, totalPages: 2 });
		expect(res.body.items).toHaveLength(1);
	});
});

describe("PATCH y DELETE", () => {
	it("actualiza, valida con el cupón combinado y elimina", async () => {
		const { body } = await create(validBody());
		const patch = (changes: object) => request(app).patch(`${BASE}/${body._id}`).set("Cookie", sessions.admin).send(changes);
		expect((await patch({ active: false })).body.active).toBe(false);
		expect((await patch({ value: 200 })).status).toBe(400);
		expect(
			(await request(app).delete(`${BASE}/${body._id}`).set("Cookie", sessions.admin).send({ password: ADMIN_PASSWORD })).status,
		).toBe(200);
		expect((await patch({ active: true })).status).toBe(404);
	});
});

describe("POST /api/coupons/validate", () => {
	it("calcula el descuento con los precios de la base", async () => {
		await create(validBody());
		const res = await validate("verano10");
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ subtotal: 2000, discount: 200, total: 1800 });
	});

	it("el monto fijo nunca supera el subtotal", async () => {
		await create(validBody({ name: "FIJO", discountType: "fixed", value: 5000 }));
		expect((await validate("FIJO")).body).toMatchObject({ discount: 2000, total: 0 });
	});

	it("rechaza cupones vencidos, agotados, desactivados o bajo el mínimo", async () => {
		await CouponModel.create({ name: "VENCIDO", value: 10, active: true, expiration: new Date(Date.now() - 1000) });
		await CouponModel.create({ name: "AGOTADO", value: 10, active: true, uses: 1, usedCount: 1 });
		await create(validBody({ name: "OFF", active: false }));
		await create(validBody({ name: "MINIMO", minAmount: 10_000 }));
		for (const code of ["VENCIDO", "AGOTADO", "OFF", "MINIMO"]) {
			expect((await validate(code)).status).toBe(400);
		}
		expect((await validate("NOEXISTE")).status).toBe(404);
	});

	it("un cupón de otro cliente se informa como inexistente", async () => {
		await create(validBody({ name: "VIP", userId: String(new mongoose.Types.ObjectId()) }));
		expect((await validate("VIP")).status).toBe(404);
		await create(validBody({ name: "MIO", userId: clientId }));
		expect((await validate("MIO")).status).toBe(200);
	});
});

describe("kits, sub-categorías e impacto", () => {
	const kitBody = (code: string) => ({
		code,
		kits: [{ quantity: 2, components: [{ product_id: productId, quantity: 1 }] }],
	});
	const post = (body: object) => request(app).post(`${BASE}/validate`).set("Cookie", sessions.client).send(body);

	it("calcula el descuento sobre un kit del carrito", async () => {
		await create(validBody({ name: "KIT10", appliesTo: "kit", productIds: [productId] }));
		const res = await post(kitBody("KIT10"));
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ subtotal: 2000, discount: 200, appliesTo: "kit" });
	});

	it("rechaza un carrito vacío", async () => {
		await create(validBody({ name: "VACIO" }));
		expect((await post({ code: "VACIO" })).status).toBe(400);
	});

	it("guarda las sub-categorías y el modo de aplicación", async () => {
		const sub = String(new mongoose.Types.ObjectId());
		const res = await create(validBody({ name: "SUBCAT", subcategoryIds: [sub], appliesTo: "kit" }));
		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({ subcategoryIds: [sub], appliesTo: "kit" });
		expect((await create(validBody({ name: "MAL", appliesTo: "otro" }))).status).toBe(400);
	});

	it("el impacto separa efectivo y transferencia y excluye cancelados de los ingresos", async () => {
		const { OrderModel } = await import("../src/models/order.model");
		const coupon = (await create(validBody({ name: "IMPACTO" }))).body;
		const base = { user_id: new mongoose.Types.ObjectId(), items: [], currency: "ARS", coupon: "IMPACTO" };
		await OrderModel.create([
			{ ...base, total: 1000, payment_method: "CASH", status: "PAID" },
			{ ...base, total: 500, payment_method: "DIRECT_WIRE", status: "PAID" },
			{ ...base, total: 700, payment_method: "DIRECT_WIRE", status: "CANCELLED" },
		]);
		const res = await request(app).get(`${BASE}/${coupon._id}/impact`).set("Cookie", sessions.admin);
		expect(res.status).toBe(200);
		expect(res.body.CASH).toMatchObject({ orders: 1, paidOrders: 1, revenue: 1000 });
		expect(res.body.DIRECT_WIRE).toMatchObject({ orders: 2, paidOrders: 1, cancelledOrders: 1, revenue: 500 });
		expect((await request(app).get(`${BASE}/${coupon._id}/impact`).set("Cookie", sessions.client)).status).toBe(403);
	});
});

describe("canje de usos", () => {
	it("dos canjes simultáneos de un cupón de un solo uso: solo uno prospera", async () => {
		const { couponUseCases } = await import("../src/useCases/coupon.useCases");
		await create(validBody({ name: "UNICO", uses: 1 }));
		const results = await Promise.allSettled([couponUseCases.redeem("UNICO"), couponUseCases.redeem("UNICO")]);
		expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
		expect((await CouponModel.findOne({ name: "UNICO" }))?.usedCount).toBe(1);
	});
});

describe("DELETE /api/coupons/:id", () => {
	it("requires the admin password and deletes an unreferenced coupon", async () => {
		const coupon = (await create(validBody({ name: "BORRAR" }))).body;
		const wrong = await request(app)
			.delete(`${BASE}/${coupon._id}`)
			.set("Cookie", sessions.admin)
			.send({ password: "Wrong123!" });
		expect(wrong.status).toBe(403);

		const deleted = await request(app)
			.delete(`${BASE}/${coupon._id}`)
			.set("Cookie", sessions.admin)
			.send({ password: ADMIN_PASSWORD });
		expect(deleted.status).toBe(200);
		expect(await CouponModel.findById(coupon._id)).toBeNull();
	});

	it("hides a coupon with order references and leaves it for maintenance", async () => {
		const { OrderModel } = await import("../src/models/order.model");
		const coupon = (await create(validBody({ name: "REFERENCIADO" }))).body;
		await OrderModel.create({
			user_id: new mongoose.Types.ObjectId(),
			items: [],
			currency: "ARS",
			coupon: "REFERENCIADO",
			total: 1000,
			payment_method: "CASH",
			status: "PAID",
		});

		const response = await request(app)
			.delete(`${BASE}/${coupon._id}`)
			.set("Cookie", sessions.admin)
			.send({ password: ADMIN_PASSWORD });
		expect(response.status).toBe(202);
		const pending = await CouponModel.findById(coupon._id);
		expect(pending?.active).toBe(false);
		expect(pending?.pendingDeletion).toBe(true);
	});
});
