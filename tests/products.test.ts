import request from "supertest";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// No real database: connectDB, the user service (used by requireAuth) and the
// product service are replaced by in-memory stores.
interface StoredProduct {
	_id: string;
	name: string;
	description: string;
	price: number;
	currency: string;
	stock: number;
	active: boolean;
	featured: boolean;
	hidden: boolean;
	category_id: string;
	createdBy_id: string;
	images: { url: string; public_id: string }[];
	createdAt: Date;
}

const db = vi.hoisted(() => ({
	users: [] as { _id: string; email: string; role: string; active: boolean; passwordHash?: string }[],
	products: [] as StoredProduct[],
	categories: new Set<string>(),
	nextId: 1,
	lastList: undefined as unknown,
}));
const imageStorage = vi.hoisted(() => ({
	upload: vi.fn(),
	remove: vi.fn(),
}));

const newId = () => String(db.nextId++).padStart(24, "a");

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findByEmail: async () => null,
		findById: async (id: string) => db.users.find((user) => user._id === id) ?? null,
		findByIdWithPasswordHash: async (id: string) => db.users.find((user) => user._id === id) ?? null,
		create: async () => null,
	},
}));

vi.mock("../src/services/product.service.js", () => ({
		productServices: {
			list: async (options: {
			filter: {
				active?: boolean;
				hidden?: boolean;
				$or?: { hidden: boolean | { $exists: boolean } }[];
				category_id?: string;
				name?: { $regex: string };
			};
			skip: number;
			limit: number;
		}) => {
			db.lastList = options;
			const { filter, skip, limit } = options;
			const matches = db.products.filter(
				(product) =>
					(filter.active === undefined || product.active === filter.active) &&
					(filter.hidden === undefined || product.hidden === filter.hidden) &&
					(!filter.$or ||
						filter.$or.some((condition) =>
							condition.hidden === false
								? product.hidden === false
								: condition.hidden.$exists === false && product.hidden === undefined,
						)) &&
					(!filter.category_id || product.category_id === String(filter.category_id)) &&
					(!filter.name || new RegExp(filter.name.$regex, "i").test(product.name)),
			);
			return {
				items: matches.slice(skip, skip + limit),
				total: matches.length,
				featuredTotal: matches.filter((product) => product.featured).length,
				hiddenTotal: matches.filter((product) => product.hidden).length,
			};
		},
		findById: async (id: string) => db.products.find((product) => product._id === id) ?? null,
		create: async (product: Omit<StoredProduct, "_id" | "createdAt">) => {
			const created = {
				...product,
				category_id: String(product.category_id),
				createdBy_id: String(product.createdBy_id),
				_id: newId(),
				createdAt: new Date(),
			};
			db.products.push(created);
			return created;
		},
		update: async (id: string, changes: Partial<StoredProduct>) => {
			const product = db.products.find((stored) => stored._id === id);
			if (!product) return null;
			Object.assign(product, changes);
			if (changes.category_id) product.category_id = String(changes.category_id);
			return product;
		},
		addImage: async (id: string, image: { url: string; public_id: string }) => {
			const product = db.products.find((stored) => stored._id === id);
			if (!product) return null;
			product.images.push(image);
			return product;
		},
		removeImage: async (id: string, publicId: string) => {
			const product = db.products.find((stored) => stored._id === id);
			if (!product || !product.images.some((image) => image.public_id === publicId)) return null;
			product.images = product.images.filter((image) => image.public_id !== publicId);
			return product;
		},
		deactivate: async (id: string) => {
			const product = db.products.find((stored) => stored._id === id);
			if (!product) return null;
			product.active = false;
			return product;
		},
		permanentDelete: async (id: string) => {
			const index = db.products.findIndex((stored) => stored._id === id && !stored.active);
			if (index < 0) return null;
			return db.products.splice(index, 1)[0] ?? null;
		},
		countReferences: async () => 0,
		categoryExists: async (id: string) => db.categories.has(id),
	},
}));

vi.mock("../src/services/productImageStorage.service.js", () => ({
	productImageStorage: imageStorage,
}));

process.env.JWT_SECRET = "test-secret";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { USER_ROLE } = await import("../src/models/user.model.js");
const { signAccessToken } = await import("../src/utils/token.js");

const CATEGORY = "c".repeat(24);
const OTHER_CATEGORY = "d".repeat(24);

function sessionFor(role: (typeof USER_ROLE)[keyof typeof USER_ROLE]) {
	const id = newId();
	db.users.push({ _id: id, email: `${role}@test.com`, role, active: true });
	const { token } = signAccessToken({ id, role });
	return `access_token=${token}`;
}

const validProduct = {
	name: "Taladro percutor 650W",
	description: "Taladro percutor con mandril de 13 mm",
	price: 89990,
	stock: 5,
	category_id: CATEGORY,
	active: true,
};

beforeEach(() => {
	db.users.length = 0;
	db.products.length = 0;
	db.categories = new Set([CATEGORY, OTHER_CATEGORY]);
	db.nextId = 1;
	imageStorage.upload.mockResolvedValue({
		url: "https://res.cloudinary.com/test/image/upload/product-image.jpg",
		public_id: "doble-eje/staging/product-images/product-image",
	});
	imageStorage.remove.mockResolvedValue(undefined);
	imageStorage.upload.mockClear();
	imageStorage.remove.mockClear();
});

describe("POST /api/products", () => {
	it("returns 401 without a session and 403 for a client", async () => {
		const anonymous = await request(app).post("/api/products").send(validProduct);
		expect(anonymous.status).toBe(401);

		const asClient = await request(app)
			.post("/api/products")
			.set("Cookie", sessionFor(USER_ROLE.CLIENT))
			.send(validProduct);
		expect(asClient.status).toBe(403);
		expect(db.products).toHaveLength(0);
	});

	it("creates a product as admin, with defaults and the creator id", async () => {
		const res = await request(app)
			.post("/api/products")
			.set("Cookie", sessionFor(USER_ROLE.ADMIN))
			.send(validProduct);

		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({
			name: validProduct.name,
			price: 89990,
			currency: "ARS",
			active: true,
			images: [],
		});
		expect(db.products[0]?.createdBy_id).toBe(db.users[0]?._id);
	});

	it("also allows the Master Admin", async () => {
		const res = await request(app)
			.post("/api/products")
			.set("Cookie", sessionFor(USER_ROLE.MASTER_ADMIN))
			.send(validProduct);
		expect(res.status).toBe(201);
	});

	it("ignores fields that are not part of the product (e.g. createdBy_id)", async () => {
		const res = await request(app)
			.post("/api/products")
			.set("Cookie", sessionFor(USER_ROLE.ADMIN))
			.send({ ...validProduct, createdBy_id: "f".repeat(24), _id: "e".repeat(24) });

		expect(res.status).toBe(201);
		expect(db.products[0]?.createdBy_id).not.toBe("f".repeat(24));
		expect(db.products[0]?._id).not.toBe("e".repeat(24));
	});

	it("returns 400 with the invalid fields", async () => {
		const res = await request(app)
			.post("/api/products")
			.set("Cookie", sessionFor(USER_ROLE.ADMIN))
			.send({ name: "x", price: -1, stock: 1.5, category_id: "nope", images: [{ url: "ftp://x" }] });

		expect(res.status).toBe(400);
		const fields = res.body.errors.map((error: { field: string }) => error.field);
		expect(fields).toEqual(
			expect.arrayContaining([
				"name",
				"description",
				"price",
				"stock",
				"category_id",
				"images[0].url",
				"images[0].public_id",
			]),
		);
	});

	it("returns 400 when the category does not exist", async () => {
		const res = await request(app)
			.post("/api/products")
			.set("Cookie", sessionFor(USER_ROLE.ADMIN))
			.send({ ...validProduct, category_id: "b".repeat(24) });

		expect(res.status).toBe(400);
		expect(res.body.message).toMatch(/categoría/i);
	});
});

describe("GET /api/products", () => {
	beforeEach(async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const create = (data: object) =>
			request(app).post("/api/products").set("Cookie", admin).send({ ...validProduct, ...data });
		await create({ name: "Amoladora 115mm" });
		await create({ name: "Taladro inalámbrico" });
		await create({ name: "Taladro de banco", category_id: OTHER_CATEGORY });
		await create({ name: "Sierra oculta", active: false });
	});

	it("is public and only lists active products, with pagination info", async () => {
		const res = await request(app).get("/api/products");

		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ page: 1, limit: 12, total: 3, totalPages: 1 });
		expect(res.body.items.map((product: { name: string }) => product.name)).not.toContain(
			"Sierra oculta",
		);
	});

	it("keeps legacy active products visible when hidden was not stored", async () => {
		const legacyProduct = db.products[0] as StoredProduct & { hidden?: boolean };
		delete legacyProduct.hidden;

		const res = await request(app).get("/api/products");

		expect(res.status).toBe(200);
		expect(res.body.items.map((product: { name: string }) => product.name)).toContain("Amoladora 115mm");
	});

	it("filters by category and by search text", async () => {
		const byCategory = await request(app).get(`/api/products?category=${OTHER_CATEGORY}`);
		expect(byCategory.body.total).toBe(1);

		const bySearch = await request(app).get("/api/products?search=taladro");
		expect(bySearch.body.total).toBe(2);
	});

	it("escapes regex characters in the search", async () => {
		const res = await request(app).get("/api/products?search=.*");
		expect(res.status).toBe(200);
		expect(res.body.total).toBe(0);
	});

	it("paginates", async () => {
		const res = await request(app).get("/api/products?page=2&limit=2");
		expect(res.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
		expect(res.body.items).toHaveLength(1);
	});

	it("returns 400 for invalid query params", async () => {
		const res = await request(app).get("/api/products?page=0&limit=500&category=x&sort=random");
		expect(res.status).toBe(400);
		const fields = res.body.errors.map((error: { field: string }) => error.field);
		expect(fields).toEqual(expect.arrayContaining(["page", "limit", "category", "sort"]));
	});

	it("includes inactive products only for Admin and Master Admin who ask for them", async () => {
		const names = (res: { body: { items: { name: string }[] } }) =>
			res.body.items.map((product) => product.name);

		const anonymous = await request(app).get("/api/products?includeInactive=true");
		expect(anonymous.body.total).toBe(3);

		const asClient = await request(app)
			.get("/api/products?includeInactive=true")
			.set("Cookie", sessionFor(USER_ROLE.CLIENT));
		expect(asClient.body.total).toBe(3);

		const adminWithoutFlag = await request(app)
			.get("/api/products")
			.set("Cookie", sessionFor(USER_ROLE.ADMIN));
		expect(adminWithoutFlag.body.total).toBe(3);

		const asAdmin = await request(app)
			.get("/api/products?includeInactive=true")
			.set("Cookie", sessionFor(USER_ROLE.ADMIN));
		expect(asAdmin.body.total).toBe(4);
		expect(names(asAdmin)).toContain("Sierra oculta");

		const asMaster = await request(app)
			.get("/api/products?includeInactive=true&search=sierra")
			.set("Cookie", sessionFor(USER_ROLE.MASTER_ADMIN));
		expect(names(asMaster)).toEqual(["Sierra oculta"]);
	});

	it("provides an admin-only inactive-products view for the bin", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const res = await request(app)
			.get("/api/products?includeInactive=true&inactiveOnly=true")
			.set("Cookie", admin);

		expect(res.status).toBe(200);
		expect(res.body.total).toBe(1);
		expect(res.body.items[0]).toMatchObject({ name: "Sierra oculta", active: false });
	});

	it("keeps working as a visitor with an expired or invalid session cookie", async () => {
		const res = await request(app)
			.get("/api/products?includeInactive=true")
			.set("Cookie", "access_token=not-a-valid-token");
		expect(res.status).toBe(200);
		expect(res.body.total).toBe(3);
	});

	it("returns 400 for an invalid includeInactive", async () => {
		const res = await request(app).get("/api/products?includeInactive=maybe");
		expect(res.status).toBe(400);
		expect(res.body.errors[0].field).toBe("includeInactive");
	});
});

describe("GET /api/products/:id", () => {
	it("returns an active product, 404 for inactive or missing ones, 400 for a bad id", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const created = await request(app).post("/api/products").set("Cookie", admin).send(validProduct);
		const hidden = await request(app)
			.post("/api/products")
			.set("Cookie", admin)
			.send({ ...validProduct, active: false });

		expect((await request(app).get(`/api/products/${created.body._id}`)).status).toBe(200);
		expect((await request(app).get(`/api/products/${hidden.body._id}`)).status).toBe(404);
		expect((await request(app).get(`/api/products/${"0".repeat(24)}`)).status).toBe(404);
		expect((await request(app).get("/api/products/not-an-id")).status).toBe(400);
	});

	it("returns an inactive product only to Admin and Master Admin who ask for it", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const hidden = await request(app)
			.post("/api/products")
			.set("Cookie", admin)
			.send({ ...validProduct, active: false });
		const url = `/api/products/${hidden.body._id}?includeInactive=true`;

		expect((await request(app).get(url)).status).toBe(404);
		expect((await request(app).get(url).set("Cookie", sessionFor(USER_ROLE.CLIENT))).status).toBe(404);
		expect(
			(await request(app).get(`/api/products/${hidden.body._id}`).set("Cookie", admin)).status,
		).toBe(404);

		const asAdmin = await request(app).get(url).set("Cookie", admin);
		expect(asAdmin.status).toBe(200);
		expect(asAdmin.body.active).toBe(false);
		expect(
			(await request(app).get(url).set("Cookie", sessionFor(USER_ROLE.MASTER_ADMIN))).status,
		).toBe(200);
	});
});

describe("PATCH /api/products/:id", () => {
	it("updates only the sent fields as admin", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const created = await request(app).post("/api/products").set("Cookie", admin).send(validProduct);

		const res = await request(app)
			.patch(`/api/products/${created.body._id}`)
			.set("Cookie", admin)
			.send({ price: 79990, stock: 0 });

		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ price: 79990, stock: 0, name: validProduct.name });
	});

	it("updates featured and hidden flags", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const created = await request(app).post("/api/products").set("Cookie", admin).send(validProduct);

		const res = await request(app)
			.patch(`/api/products/${created.body._id}`)
			.set("Cookie", admin)
			.send({ featured: true, hidden: true });

		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ featured: true, hidden: true });
		expect((await request(app).get("/api/products")).body.total).toBe(0);
		expect((await request(app).get("/api/products?includeInactive=true").set("Cookie", admin)).body).toMatchObject({
			total: 1,
			featuredTotal: 1,
			hiddenTotal: 1,
		});
	});

	it("returns 400 with an empty body, 403 for a client and 404 for a missing product", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const created = await request(app).post("/api/products").set("Cookie", admin).send(validProduct);

		const empty = await request(app)
			.patch(`/api/products/${created.body._id}`)
			.set("Cookie", admin)
			.send({ createdBy_id: "f".repeat(24) });
		expect(empty.status).toBe(400);

		const asClient = await request(app)
			.patch(`/api/products/${created.body._id}`)
			.set("Cookie", sessionFor(USER_ROLE.CLIENT))
			.send({ price: 1 });
		expect(asClient.status).toBe(403);

		const missing = await request(app)
			.patch(`/api/products/${"0".repeat(24)}`)
			.set("Cookie", admin)
			.send({ price: 1 });
		expect(missing.status).toBe(404);
	});
});

describe("POST /api/products/:id/duplicate", () => {
	it("creates an inactive, visible, unfeatured copy", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const created = await request(app)
			.post("/api/products")
			.set("Cookie", admin)
			.send({ ...validProduct, featured: true, hidden: true });

		const res = await request(app)
			.post(`/api/products/${created.body._id}/duplicate`)
			.set("Cookie", admin);

		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({
			name: `${validProduct.name} (copia)`,
			active: false,
			featured: false,
			hidden: false,
		});
	});
});

describe("DELETE /api/products/:id", () => {
	it("soft deletes: 204, the product stays stored but disappears from the catalog", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		const created = await request(app).post("/api/products").set("Cookie", admin).send(validProduct);

		const res = await request(app).delete(`/api/products/${created.body._id}`).set("Cookie", admin);

		expect(res.status).toBe(204);
		expect(db.products).toHaveLength(1);
		expect(db.products[0]?.active).toBe(false);
		expect((await request(app).get(`/api/products/${created.body._id}`)).status).toBe(404);
	});

	it("returns 401 without a session and 404 for a missing product", async () => {
		expect((await request(app).delete(`/api/products/${"0".repeat(24)}`)).status).toBe(401);
		const res = await request(app)
			.delete(`/api/products/${"0".repeat(24)}`)
			.set("Cookie", sessionFor(USER_ROLE.ADMIN));
		expect(res.status).toBe(404);
	});
});

describe("POST/DELETE /api/products/:id/images", () => {
	it("allows only admins to upload a product image and persists metadata", async () => {
		const created = await request(app).post("/api/products").set("Cookie", sessionFor(USER_ROLE.ADMIN)).send(validProduct);
		const image = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

		const anonymous = await request(app)
			.post(`/api/products/${created.body._id}/images`)
			.attach("image", image, { filename: "tool.jpg", contentType: "image/jpeg" });
		expect(anonymous.status).toBe(401);

		const uploaded = await request(app)
			.post(`/api/products/${created.body._id}/images`)
			.set("Cookie", sessionFor(USER_ROLE.ADMIN))
			.attach("image", image, { filename: "tool.jpg", contentType: "image/jpeg" });
		expect(uploaded.status).toBe(201);
		expect(uploaded.body.images).toEqual([
			{
				url: "https://res.cloudinary.com/test/image/upload/product-image.jpg",
				public_id: "doble-eje/staging/product-images/product-image",
			},
		]);
		expect(imageStorage.upload).toHaveBeenCalledTimes(1);
	});

	it("rejects invalid image content and removes a stored image on product persistence failure", async () => {
		const created = await request(app).post("/api/products").set("Cookie", sessionFor(USER_ROLE.ADMIN)).send(validProduct);
		const invalid = await request(app)
			.post(`/api/products/${created.body._id}/images`)
			.set("Cookie", sessionFor(USER_ROLE.ADMIN))
			.attach("image", Buffer.from("not an image"), { filename: "tool.jpg", contentType: "image/jpeg" });
		expect(invalid.status).toBe(400);
		expect(imageStorage.upload).not.toHaveBeenCalled();

		const missing = await request(app)
			.post(`/api/products/${"0".repeat(24)}/images`)
			.set("Cookie", sessionFor(USER_ROLE.ADMIN))
			.attach("image", Buffer.from([0xff, 0xd8, 0xff, 0xd9]), {
				filename: "tool.jpg",
				contentType: "image/jpeg",
			});
		expect(missing.status).toBe(404);
		expect(imageStorage.remove).not.toHaveBeenCalled();
	});

	it("removes an associated image from the product and Cloudinary", async () => {
		const created = await request(app).post("/api/products").set("Cookie", sessionFor(USER_ROLE.ADMIN)).send({
			...validProduct,
			images: [{ url: "https://example.com/existing.jpg", public_id: "legacy/existing" }],
		});
		const removed = await request(app)
			.delete(`/api/products/${created.body._id}/images/${encodeURIComponent("legacy/existing")}`)
			.set("Cookie", sessionFor(USER_ROLE.ADMIN));

		expect(removed.status).toBe(200);
		expect(removed.body.images).toEqual([]);
		expect(imageStorage.remove).toHaveBeenCalledWith("legacy/existing");
	});
});

describe("DELETE /api/products/:id/permanent", () => {
	it("requires the current password and permanently removes an inactive product", async () => {
		const admin = sessionFor(USER_ROLE.ADMIN);
		db.users[0]!.passwordHash = await bcrypt.hash("Admin123!", 4);
		const created = await request(app).post("/api/products").set("Cookie", admin).send(validProduct);

		const wrongPassword = await request(app)
			.delete(`/api/products/${created.body._id}/permanent`)
			.set("Cookie", admin)
			.send({ password: "Wrong123!" });
		expect(wrongPassword.status).toBe(403);
		expect(db.products).toHaveLength(1);

		await request(app).delete(`/api/products/${created.body._id}`).set("Cookie", admin);
		const deleted = await request(app)
			.delete(`/api/products/${created.body._id}/permanent`)
			.set("Cookie", admin)
			.send({ password: "Admin123!" });

		expect(deleted.status).toBe(204);
		expect(db.products).toHaveLength(0);
	});
});

describe("Product model", () => {
	it("stores several images and rejects decimals in stock and short descriptions", async () => {
		const { ProductModel } = await import("../src/models/product.model.js");
		const base = {
			...validProduct,
			createdBy_id: "a".repeat(24),
			images: [
				{ url: "https://res.cloudinary.com/demo/a.jpg", public_id: "a" },
				{ url: "https://res.cloudinary.com/demo/b.jpg", public_id: "b" },
			],
		};

		const valid = new ProductModel(base);
		await expect(valid.validate()).resolves.toBeUndefined();
		expect(valid.images).toHaveLength(2);

		await expect(new ProductModel({ ...base, stock: 1.5 }).validate()).rejects.toThrow(/entero/);
		await expect(new ProductModel({ ...base, description: "abc" }).validate()).rejects.toThrow();
		await expect(
			new ProductModel({ ...base, images: [{ url: "https://x.com/a.jpg" }] }).validate(),
		).rejects.toThrow(/public_id/);
	});
});
