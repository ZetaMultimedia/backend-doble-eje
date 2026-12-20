import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Real MongoDB (mongodb-memory-server, like the category and zone tests).
type App = Parameters<typeof request>[0];
let app: App;
let CategoryModel: typeof import("../src/models/category.model").CategoryModel;
let ProductModel: typeof import("../src/models/product.model").ProductModel;
let KitModel: typeof import("../src/models/kit.model").KitModel;
let OrderModel: typeof import("../src/models/order.model").OrderModel;
let UserModel: typeof import("../src/models/user.model").UserModel;
let USER_ROLE: typeof import("../src/models/user.model").USER_ROLE;
let signAccessToken: typeof import("../src/utils/token").signAccessToken;
let memoryServer: { stop: () => Promise<boolean> } | undefined;

let sessions: Record<"admin" | "client", string>;
let adminId: Types.ObjectId;

// Catalog used in every test:
//   Taladros   > Taladros 18V
//   Baterías   > Baterías 18V, Baterías 12V, Baterías viejas (inactive)
//   Cargadores > Cargadores 18V
const ids = {} as Record<
	| "taladros"
	| "baterias"
	| "cargadores"
	| "taladros18"
	| "baterias18"
	| "baterias12"
	| "bateriasViejas"
	| "cargadores18",
	string
>;
const products = {} as Record<
	"taladro18" | "bateria18" | "bateria12" | "cargador18" | "bateriaInactiva" | "taladroUsd",
	string
>;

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
	return { id: user._id, cookie: `access_token=${token}` };
}

async function category(name: string, parent?: string, isActive = true) {
	const created = await CategoryModel.create({ name, parent_id: parent ?? null, isActive });
	return String(created._id);
}

async function product(
	name: string,
	categoryId: string,
	subcategoryId: string | null,
	extra: Partial<{ price: number; stock: number; active: boolean; currency: string }> = {},
) {
	const created = await ProductModel.create({
		name,
		description: "Producto de prueba",
		price: extra.price ?? 1000,
		currency: extra.currency ?? "ARS",
		stock: extra.stock ?? 10,
		active: extra.active ?? true,
		category_id: categoryId,
		subcategory_id: subcategoryId,
		createdBy_id: adminId,
		images: [],
	});
	return String(created._id);
}

const kit18 = () => ({
	name: "Kit 18V",
	compatibility: {
		requiredSubcategoryIds: [ids.taladros18, ids.baterias18],
		allowedSubcategoryIds: [ids.cargadores18],
	},
});

async function createKit(body: object = kit18(), cookie = sessions.admin) {
	return await request(app).post("/api/kits").set("Cookie", cookie).send(body);
}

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
		process.env.MONGO_URI = server.getUri("kit-tests");
	}

	({ CategoryModel } = await import("../src/models/category.model"));
	({ ProductModel } = await import("../src/models/product.model"));
	({ KitModel } = await import("../src/models/kit.model"));
	({ OrderModel } = await import("../src/models/order.model"));
	({ UserModel, USER_ROLE } = await import("../src/models/user.model"));
	({ signAccessToken } = await import("../src/utils/token"));
	app = (await import("../src/app")).default;

	await mongoose.connect(process.env.MONGO_URI);
	await mongoose.connection.dropDatabase();
	await UserModel.syncIndexes();

	const admin = await createUser(USER_ROLE.ADMIN, "admin@test.com");
	const client = await createUser(USER_ROLE.CLIENT, "client@test.com");
	adminId = admin.id;
	sessions = { admin: admin.cookie, client: client.cookie };
}, 120_000);

beforeEach(async () => {
	await Promise.all([
		CategoryModel.deleteMany({}),
		ProductModel.deleteMany({}),
		KitModel.deleteMany({}),
		OrderModel.deleteMany({}),
	]);
	ids.taladros = await category("Taladros");
	ids.baterias = await category("Baterías");
	ids.cargadores = await category("Cargadores");
	ids.taladros18 = await category("Taladros 18V", ids.taladros);
	ids.baterias18 = await category("Baterías 18V", ids.baterias);
	ids.baterias12 = await category("Baterías 12V", ids.baterias);
	ids.bateriasViejas = await category("Baterías viejas", ids.baterias, false);
	ids.cargadores18 = await category("Cargadores 18V", ids.cargadores);

	products.taladro18 = await product("Taladro 18V", ids.taladros, ids.taladros18, { price: 50000, stock: 3 });
	products.bateria18 = await product("Batería 18V", ids.baterias, ids.baterias18, { price: 20000, stock: 5 });
	products.bateria12 = await product("Batería 12V", ids.baterias, ids.baterias12, { price: 15000 });
	products.cargador18 = await product("Cargador 18V", ids.cargadores, ids.cargadores18, { price: 9000 });
	products.bateriaInactiva = await product("Batería 18V vieja", ids.baterias, ids.baterias18, {
		active: false,
	});
	products.taladroUsd = await product("Taladro 18V importado", ids.taladros, ids.taladros18, {
		price: 80,
		currency: "USD",
	});
});

afterAll(async () => {
	await mongoose.disconnect();
	await memoryServer?.stop();
});

describe("Product subcategory", () => {
	const newProduct = (subcategory_id: string | undefined) => ({
		name: "Amoladora 18V",
		description: "Amoladora inalámbrica",
		price: 1000,
		stock: 2,
		category_id: ids.taladros,
		subcategory_id,
	});

	it("saves the subcategory when creating a product", async () => {
		const res = await request(app)
			.post("/api/products")
			.set("Cookie", sessions.admin)
			.send(newProduct(ids.taladros18));

		expect(res.status).toBe(201);
		expect(res.body.subcategory_id).toBe(ids.taladros18);
	});

	it("rejects a subcategory of another category, inactive or top-level", async () => {
		for (const subcategory of [ids.baterias18, ids.bateriasViejas, ids.baterias]) {
			const res = await request(app)
				.post("/api/products")
				.set("Cookie", sessions.admin)
				.send(newProduct(subcategory));
			expect(res.status).toBe(400);
			expect(res.body.errors[0].field).toBe("subcategory_id");
		}
	});

	it("removes the subcategory with null and clears it when the category changes", async () => {
		const url = `/api/products/${products.bateria18}`;

		const cleared = await request(app).patch(url).set("Cookie", sessions.admin).send({ subcategory_id: null });
		expect(cleared.status).toBe(200);
		expect(cleared.body.subcategory_id).toBeNull();

		await request(app).patch(url).set("Cookie", sessions.admin).send({ subcategory_id: ids.baterias18 });
		const moved = await request(app).patch(url).set("Cookie", sessions.admin).send({ category_id: ids.cargadores });
		expect(moved.status).toBe(200);
		expect(moved.body.subcategory_id).toBeNull();

		const both = await request(app)
			.patch(url)
			.set("Cookie", sessions.admin)
			.send({ category_id: ids.baterias, subcategory_id: ids.baterias12 });
		expect(both.status).toBe(200);
		expect(both.body.subcategory_id).toBe(ids.baterias12);
	});

	it("keeps the subcategory when other fields change and validates it on edit", async () => {
		const url = `/api/products/${products.bateria18}`;
		const priced = await request(app).patch(url).set("Cookie", sessions.admin).send({ price: 21000 });
		expect(priced.body.subcategory_id).toBe(ids.baterias18);

		const wrong = await request(app).patch(url).set("Cookie", sessions.admin).send({ subcategory_id: ids.taladros18 });
		expect(wrong.status).toBe(400);
	});

	it("filters the catalog by subcategory", async () => {
		const res = await request(app).get("/api/products").query({ subcategory: ids.baterias18 });
		expect(res.body.items.map((item: { name: string }) => item.name)).toEqual(["Batería 18V"]);
	});
});

describe("Kit rules (admin)", () => {
	it("only lets Admin and Master Admin create rules and returns subcategory names", async () => {
		expect((await request(app).post("/api/kits").send(kit18())).status).toBe(401);
		expect((await createKit(kit18(), sessions.client)).status).toBe(403);

		const res = await createKit();
		expect(res.status).toBe(201);
		expect(res.body.active).toBe(true);
		const required = res.body.compatibility.requiredSubcategoryIds.map((sub: { name: string }) => sub.name);
		expect(required).toEqual(["Taladros 18V", "Baterías 18V"]);
		// Required subcategories are allowed too, so validate() accepts them.
		const allowed = res.body.compatibility.allowedSubcategoryIds.map((sub: { _id: string }) => sub._id);
		expect(allowed).toEqual(expect.arrayContaining([ids.cargadores18, ids.taladros18, ids.baterias18]));
	});

	it("rejects empty rules, unknown, inactive or top-level ids and bad combinations", async () => {
		const empty = await createKit({ name: "Vacío", compatibility: {} });
		expect(empty.status).toBe(400);
		expect(empty.body.errors[0].field).toBe("compatibility");

		for (const id of [new Types.ObjectId().toString(), ids.bateriasViejas, ids.baterias]) {
			const res = await createKit({ name: "Malo", compatibility: { requiredSubcategoryIds: [id] } });
			expect(res.status).toBe(400);
		}

		const badId = await createKit({ name: "Malo", compatibility: { requiredSubcategoryIds: ["x"] } });
		expect(badId.status).toBe(400);
		const badKey = await createKit({ name: "Malo", compatibility: { products: [products.taladro18] } });
		expect(badKey.status).toBe(400);
		const badQuantity = await createKit({
			name: "Malo",
			compatibility: { combinations: [{ subcategoryIds: [ids.baterias18], quantity: 0 }] },
		});
		expect(badQuantity.status).toBe(400);
		expect(await KitModel.countDocuments()).toBe(0);
	});

	it("lists active rules publicly and inactive ones only for admins", async () => {
		const active = await createKit();
		await createKit({ ...kit18(), name: "Kit viejo", active: false });

		const publicList = await request(app).get("/api/kits").query({ includeInactive: true });
		expect(publicList.body.map((kit: { name: string }) => kit.name)).toEqual(["Kit 18V"]);

		const adminList = await request(app)
			.get("/api/kits")
			.query({ includeInactive: true })
			.set("Cookie", sessions.admin);
		expect(adminList.body).toHaveLength(2);

		expect((await request(app).get(`/api/kits/${active.body._id}`)).status).toBe(200);
	});

	it("updates and deactivates a rule", async () => {
		const created = await createKit();
		const url = `/api/kits/${created.body._id}`;

		const updated = await request(app)
			.patch(url)
			.set("Cookie", sessions.admin)
			.send({ name: "Kit 18V Pro", compatibility: { requiredSubcategoryIds: [ids.taladros18] } });
		expect(updated.status).toBe(200);
		expect(updated.body.name).toBe("Kit 18V Pro");
		expect(updated.body.compatibility.requiredSubcategoryIds).toHaveLength(1);

		expect((await request(app).patch(url).set("Cookie", sessions.admin).send({})).status).toBe(400);
		expect((await request(app).delete(url).set("Cookie", sessions.client)).status).toBe(403);

		const removed = await request(app).delete(url).set("Cookie", sessions.admin);
		expect(removed.status).toBe(200);
		expect((await request(app).get(url)).status).toBe(404);
		expect((await request(app).get(url).set("Cookie", sessions.admin)).body.active).toBe(false);
	});
});

describe("GET /api/products/:id/compatible", () => {
	it("returns the active products of the compatible subcategories", async () => {
		const kit = await createKit();
		const res = await request(app).get(`/api/products/${products.taladro18}/compatible`);

		expect(res.status).toBe(200);
		expect(res.body.kits).toEqual([{ _id: kit.body._id, name: "Kit 18V" }]);
		const names = res.body.items.map((item: { name: string }) => item.name);
		expect(names).toEqual(["Batería 18V", "Cargador 18V", "Taladro 18V importado"]);
		// Not itself, not other voltages, not inactive products.
		expect(names).not.toContain("Taladro 18V");
		expect(names).not.toContain("Batería 12V");
		expect(names).not.toContain("Batería 18V vieja");
	});

	it("is symmetric: the battery is compatible with the drill and vice versa", async () => {
		await createKit();
		const res = await request(app).get(`/api/products/${products.bateria18}/compatible`);
		const names = res.body.items.map((item: { name: string }) => item.name);
		expect(names).toEqual(expect.arrayContaining(["Taladro 18V", "Cargador 18V"]));
	});

	it("returns nothing for products outside every rule and ignores inactive rules", async () => {
		await createKit({ ...kit18(), active: false });
		const res = await request(app).get(`/api/products/${products.taladro18}/compatible`);
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ kits: [], items: [], total: 0 });

		await createKit();
		const outside = await request(app).get(`/api/products/${products.bateria12}/compatible`);
		expect(outside.body.total).toBe(0);
	});

	it("filters by kit, paginates and answers 404 when needed", async () => {
		const kit = await createKit();
		const url = `/api/products/${products.taladro18}/compatible`;

		const page = await request(app).get(url).query({ kit_id: kit.body._id, limit: 2 });
		expect(page.body).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });

		expect((await request(app).get(url).query({ kit_id: new Types.ObjectId().toString() })).status).toBe(404);
		expect((await request(app).get(`/api/products/${products.bateriaInactiva}/compatible`)).status).toBe(404);
		expect((await request(app).get("/api/products/no-es-id/compatible")).status).toBe(400);
	});
});

describe("POST /api/orders with kits", () => {
	const createOrder = (body: object) =>
		request(app).post("/api/orders").set("Cookie", sessions.client).send(body);

	it("persists an immutable kit snapshot with current prices and taxonomy", async () => {
		const kit = await createKit();
		const res = await createOrder({
			kits: [{
				kit_id: kit.body._id,
				quantity: 2,
				components: [
					{ product_id: products.taladro18, quantity: 1 },
					{ product_id: products.bateria18, quantity: 2 },
				],
			}],
			total: 1,
		});

		expect(res.status).toBe(201);
		expect(res.body.kits[0]).toMatchObject({
			kit_id: kit.body._id,
			name: "Kit 18V",
			quantity: 2,
			currency: "ARS",
			total: 180000,
		});
		expect(res.body.kits[0].components).toEqual(expect.arrayContaining([
			expect.objectContaining({
				product_id: products.taladro18,
				name: "Taladro 18V",
				quantity: 2,
				price: 50000,
				category_id: ids.taladros,
				subcategory_id: ids.taladros18,
			}),
		]));
	});

	it("revalidates modified rules and rejects missing kit ids", async () => {
		const kit = await createKit();
		await KitModel.updateOne(
			{ _id: kit.body._id },
			{ compatibility: { requiredSubcategoryIds: [ids.cargadores18] } },
		);

		const changed = await createOrder({
			kits: [{
				kit_id: kit.body._id,
				components: [
					{ product_id: products.taladro18, quantity: 1 },
					{ product_id: products.bateria18, quantity: 1 },
				],
			}],
		});
		expect(changed.status).toBe(400);

		const missingId = await createOrder({
			kits: [{ components: [{ product_id: products.taladro18, quantity: 1 }] }],
		});
		expect(missingId.status).toBe(400);
	});
});

describe("POST /api/kits/validate", () => {
	const validate = (body: object) => request(app).post("/api/kits/validate").send(body);

	it("accepts a complete kit and returns the total with current prices", async () => {
		const kit = await createKit();
		const res = await validate({
			kit_id: kit.body._id,
			quantity: 2,
			components: [
				{ product_id: products.taladro18, quantity: 1 },
				{ product_id: products.bateria18, quantity: 2 },
			],
		});

		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ valid: true, currency: "ARS", quantity: 2, errors: [] });
		// 2 kits x (50000 + 2 x 20000)
		expect(res.body.total).toBe(180000);
	});

	it("rejects a kit missing a required subcategory or with one that is not allowed", async () => {
		const kit = await createKit();
		const missing = await validate({
			kit_id: kit.body._id,
			components: [{ product_id: products.taladro18, quantity: 1 }],
		});
		expect(missing.status).toBe(400);
		expect(missing.body.errors.map((error: { code: string }) => error.code)).toContain("MISSING-SUBCATEGORY");

		const notAllowed = await validate({
			kit_id: kit.body._id,
			components: [
				{ product_id: products.taladro18, quantity: 1 },
				{ product_id: products.bateria18, quantity: 1 },
				{ product_id: products.bateria12, quantity: 1 },
			],
		});
		expect(notAllowed.body.errors.map((error: { code: string }) => error.code)).toContain(
			"INVALID-SUBCATEGORY",
		);
	});

	it("checks stock, currency and inactive kits", async () => {
		const kit = await createKit();
		const noStock = await validate({
			kit_id: kit.body._id,
			quantity: 4,
			components: [
				{ product_id: products.taladro18, quantity: 1 },
				{ product_id: products.bateria18, quantity: 1 },
			],
		});
		expect(noStock.body.errors.map((error: { code: string }) => error.code)).toContain("INSUFFICIENT-STOCK");

		const mixed = await validate({
			kit_id: kit.body._id,
			components: [
				{ product_id: products.taladroUsd, quantity: 1 },
				{ product_id: products.bateria18, quantity: 1 },
			],
		});
		expect(mixed.body.errors.map((error: { code: string }) => error.code)).toContain("MIXED-CURRENCIES");

		await KitModel.updateOne({ _id: kit.body._id }, { active: false });
		const inactive = await validate({
			kit_id: kit.body._id,
			components: [
				{ product_id: products.taladro18, quantity: 1 },
				{ product_id: products.bateria18, quantity: 1 },
			],
		});
		expect(inactive.body.errors.map((error: { code: string }) => error.code)).toContain("KIT-INACTIVE");
	});

	it("requires the quantity of each combination", async () => {
		const kit = await createKit({
			name: "Kit doble batería",
			compatibility: {
				requiredSubcategoryIds: [ids.taladros18],
				combinations: [{ subcategoryIds: [ids.baterias18], quantity: 2 }],
			},
		});
		const one = await validate({
			kit_id: kit.body._id,
			components: [
				{ product_id: products.taladro18, quantity: 1 },
				{ product_id: products.bateria18, quantity: 1 },
			],
		});
		expect(one.status).toBe(400);

		const two = await validate({
			kit_id: kit.body._id,
			components: [
				{ product_id: products.taladro18, quantity: 1 },
				{ product_id: products.bateria18, quantity: 2 },
			],
		});
		expect(two.status).toBe(200);
	});

	it("matches products without subcategory by their category id, not by the populated object", async () => {
		await ProductModel.updateOne({ _id: products.cargador18 }, { subcategory_id: null });
		const res = await validate({ components: [{ product_id: products.cargador18, quantity: 1 }] });
		expect(res.status).toBe(200);
		expect(res.body.components[0].subcategory_id).toBe(ids.cargadores);
	});
});
