import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jpeg, pdf, plainText, png } from "./helpers/receiptFixtures.js";

// MongoDB real: la subida pasa el pago a RECEIPT_SENT con una sola actualización
// atómica, algo que solo una base real puede demostrar con pedidos concurrentes.
// Solo se reemplaza Cloudinary.
const cloud = vi.hoisted(() => ({
	files: new Map<string, Buffer>(),
	counter: 0,
	failUpload: false,
	failFetch: false,
	onUpload: null as null | (() => Promise<void>),
}));

vi.mock("../src/services/receiptStorage.service.js", () => ({
	receiptStorage: {
		upload: vi.fn(async (buffer: Buffer, resourceType: "image" | "raw") => {
			if (cloud.failUpload) throw new Error("RECEIPT-STORAGE-UNAVAILABLE");
			await cloud.onUpload?.();
			const publicId = `doble-eje/test/payment-receipts/asset-${++cloud.counter}`;
			cloud.files.set(publicId, buffer);
			return {
				url: `https://res.cloudinary.com/demo/${resourceType}/authenticated/${publicId}`,
				public_id: publicId,
				resource_type: resourceType,
			};
		}),
		fetch: vi.fn(async (asset: { public_id: string }) => {
			const buffer = cloud.files.get(asset.public_id);
			if (cloud.failFetch || !buffer) throw new Error("RECEIPT-STORAGE-UNAVAILABLE");
			return buffer;
		}),
		remove: vi.fn(async (asset: { public_id: string }) => {
			cloud.files.delete(asset.public_id);
		}),
	},
}));

type App = Parameters<typeof request>[0];
let app: App;
let OrderModel: typeof import("../src/models/order.model").OrderModel;
let ProductModel: typeof import("../src/models/product.model").ProductModel;
let UserModel: typeof import("../src/models/user.model").UserModel;
let USER_ROLE: typeof import("../src/models/user.model").USER_ROLE;
let signAccessToken: typeof import("../src/utils/token").signAccessToken;
let receiptStorage: typeof import("../src/services/receiptStorage.service").receiptStorage;
let memoryServer: { stop: () => Promise<boolean> } | undefined;

type Session = { cookie: string; id: string };
let s: Record<"client" | "other" | "admin" | "master" | "viewer", Session>;
let taladro: string;

async function createUser(role: string, email: string): Promise<Session> {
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

async function newOrder(paymentMethod: "CASH" | "DIRECT_WIRE" = "DIRECT_WIRE", who = s.client) {
	const res = await request(app)
		.post("/api/orders")
		.set("Cookie", who.cookie)
		.send({ items: [{ product_id: taladro, quantity: 1 }], payment_method: paymentMethod });
	expect(res.status).toBe(201);
	return res.body._id as string;
}

const upload = (id: string, file: Buffer, name: string, type: string, who = s.client) =>
	request(app)
		.post(`/api/orders/${id}/receipt`)
		.set("Cookie", who.cookie)
		.attach("receipt", file, { filename: name, contentType: type });

const sendPng = (id: string, who = s.client) => upload(id, png, "pago.png", "image/png", who);
const view = (id: string, who = s.client) =>
	request(app).get(`/api/orders/${id}/receipt`).set("Cookie", who.cookie);
const remove = (id: string, who = s.client) =>
	request(app).delete(`/api/orders/${id}/receipt`).set("Cookie", who.cookie);
const review = (id: string, body: object) =>
	request(app).patch(`/api/orders/${id}/payment`).set("Cookie", s.admin.cookie).send(body);
const dbOrder = (id: string) => OrderModel.findById(id).lean();

beforeAll(async () => {
	process.env.JWT_SECRET = "test-secret";
	process.env.JWT_EXPIRES_IN = "1h";
	// Los ids de usuario se repiten entre ejecuciones del limitador, por eso se sube acá.
	// Tiene su propio archivo: receipts.rateLimit.test.ts.
	process.env.RECEIPT_WRITE_RATE_LIMIT_MAX = "1000";
	process.env.RECEIPT_READ_RATE_LIMIT_MAX = "1000";
	process.env.CLOUDINARY_RECEIPT_MAX_BYTES = "1024";
	process.env.RECEIPT_VIEWER_EMAILS = "contable@test.com, Otro@Test.com";
	if (process.env.TEST_MONGO_URI) {
		process.env.MONGO_URI = process.env.TEST_MONGO_URI;
	} else {
		const { MongoMemoryServer } = await import("mongodb-memory-server");
		const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
		memoryServer = server;
		process.env.MONGO_URI = server.getUri("receipt-tests");
	}
	({ OrderModel } = await import("../src/models/order.model"));
	({ ProductModel } = await import("../src/models/product.model"));
	({ UserModel, USER_ROLE } = await import("../src/models/user.model"));
	({ signAccessToken } = await import("../src/utils/token"));
	({ receiptStorage } = await import("../src/services/receiptStorage.service"));
	app = (await import("../src/app")).default;

	await mongoose.connect(process.env.MONGO_URI);
	await mongoose.connection.dropDatabase();
	await UserModel.syncIndexes();
	s = {
		client: await createUser(USER_ROLE.CLIENT, "client@test.com"),
		other: await createUser(USER_ROLE.CLIENT, "other@test.com"),
		admin: await createUser(USER_ROLE.ADMIN, "admin@test.com"),
		master: await createUser(USER_ROLE.MASTER_ADMIN, "master@test.com"),
		viewer: await createUser(USER_ROLE.ADMIN, "contable@test.com"),
	};
}, 120_000);

beforeEach(async () => {
	await Promise.all([OrderModel.deleteMany({}), ProductModel.deleteMany({})]);
	const product = await ProductModel.create({
		name: "Taladro",
		description: "Producto de prueba",
		price: 1000,
		stock: 50,
		active: true,
		category_id: new Types.ObjectId(),
		createdBy_id: new Types.ObjectId(),
	});
	taladro = String(product._id);
	cloud.files.clear();
	cloud.counter = 0;
	cloud.failUpload = false;
	cloud.failFetch = false;
	cloud.onUpload = null;
	process.env.RECEIPT_MAX_REPLACEMENTS = "3";
	vi.clearAllMocks();
	vi.spyOn(console, "info").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

afterAll(async () => {
	await mongoose.disconnect();
	await memoryServer?.stop();
});

describe("authentication", () => {
	it("rejects anonymous users on every receipt route", async () => {
		const id = new Types.ObjectId().toString();
		expect((await request(app).post(`/api/orders/${id}/receipt`)).status).toBe(401);
		expect((await request(app).get(`/api/orders/${id}/receipt`)).status).toBe(401);
		expect((await request(app).delete(`/api/orders/${id}/receipt`)).status).toBe(401);
	});

	it("does not change the existing order routes", async () => {
		await newOrder();
		const mine = await request(app).get("/api/orders/me").set("Cookie", s.client.cookie);
		expect(mine.status).toBe(200);
		expect(mine.body).toHaveLength(1);
	});
});

describe("receipt is optional", () => {
	it("creates cash and transfer orders without a receipt", async () => {
		for (const method of ["CASH", "DIRECT_WIRE"] as const) {
			const id = await newOrder(method);
			const order = await dbOrder(id);
			expect(order).toMatchObject({ payment_method: method, payment_status: "PENDING" });
			expect(order).not.toHaveProperty("receipt");
		}
	});

	it("lets an admin approve the payment with no receipt at all", async () => {
		const id = await newOrder("CASH");
		const res = await review(id, { status: "APPROVED" });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ status: "PAID", payment_status: "APPROVED" });
	});
});

describe("POST /api/orders/:id/receipt", () => {
	it("accepts a receipt for a cash order and for a transfer order", async () => {
		for (const method of ["CASH", "DIRECT_WIRE"] as const) {
			const id = await newOrder(method);
			const res = await sendPng(id);
			expect(res.status).toBe(201);
			expect(res.body).toMatchObject({ _id: id, payment_method: method, payment_status: "RECEIPT_SENT" });
		}
	});

	it("also accepts a PDF", async () => {
		const id = await newOrder();
		const res = await upload(id, pdf, "transferencia.pdf", "application/pdf");
		expect(res.status).toBe(201);
		expect(res.body.receipt).toMatchObject({ mime_type: "application/pdf", size: pdf.length });
		expect(receiptStorage.upload).toHaveBeenCalledWith(expect.any(Buffer), "raw");
	});

	it("saves URL, public_id, MIME, size, date and user, and records the payment event", async () => {
		const id = await newOrder();
		await upload(id, jpeg, "x.jpg", "image/jpeg");

		const saved = await dbOrder(id);
		expect(saved?.receipt).toMatchObject({
			mime_type: "image/jpeg",
			size: jpeg.length,
			uploaded_by: new Types.ObjectId(s.client.id),
		});
		expect(saved?.receipt?.url).toMatch(/^https:\/\/res\.cloudinary\.com\/.+\/authenticated\//);
		expect(saved?.receipt?.public_id).toContain("doble-eje/test/payment-receipts/");
		expect(saved?.receipt?.uploaded_at).toBeInstanceOf(Date);
		expect(saved?.payment_history).toEqual([
			expect.objectContaining({ from: "PENDING", to: "RECEIPT_SENT", by: new Types.ObjectId(s.client.id) }),
		]);
	});

	it("answers with the order and never exposes the storage URL or public_id", async () => {
		const id = await newOrder();
		const res = await sendPng(id);
		expect(res.body.receipt).toEqual({
			url: `/api/orders/${id}/receipt`,
			mime_type: "image/png",
			size: png.length,
			uploaded_at: expect.any(String),
		});
		expect(JSON.stringify(res.body)).not.toMatch(/cloudinary|public_id|doble-eje/);
	});

	it("keeps the storage data out of every other order endpoint too", async () => {
		const id = await newOrder();
		await sendPng(id);

		const responses = [
			await request(app).get(`/api/orders/${id}`).set("Cookie", s.client.cookie),
			await request(app).get("/api/orders/me").set("Cookie", s.client.cookie),
			await request(app).get("/api/orders").set("Cookie", s.admin.cookie),
			await review(id, { status: "IN_REVIEW" }),
		];
		for (const res of responses) {
			expect(res.status).toBe(200);
			expect(JSON.stringify(res.body)).not.toMatch(/cloudinary|public_id|doble-eje/);
		}
		expect(responses[0]?.body.receipt.url).toBe(`/api/orders/${id}/receipt`);
	});

	it("rejects a user who does not own the order, before reading the file", async () => {
		const id = await newOrder();
		for (const who of [s.other, s.admin, s.master]) {
			expect((await sendPng(id, who)).status).toBe(403);
		}
		expect(receiptStorage.upload).not.toHaveBeenCalled();
		expect(await dbOrder(id)).not.toHaveProperty("receipt");
	});

	it("answers 404 for unknown or malformed order ids", async () => {
		expect((await sendPng(new Types.ObjectId().toString())).status).toBe(404);
		expect((await sendPng("not-an-id")).status).toBe(404);
	});

	it("rejects files that are not allowed and leaves the order untouched", async () => {
		const id = await newOrder();

		const badType = await upload(id, plainText, "nota.txt", "text/plain");
		expect(badType.status).toBe(415);
		expect(badType.body.message).toMatch(/JPG, PNG, WEBP o PDF/);
		expect((await upload(id, png, "pago.exe", "image/png")).status).toBe(415);
		const fake = await upload(id, plainText, "pago.png", "image/png");
		expect(fake.status).toBe(415);
		expect(fake.body.message).toMatch(/contenido/);

		expect(receiptStorage.upload).not.toHaveBeenCalled();
		expect(await dbOrder(id)).toMatchObject({ payment_status: "PENDING" });
		expect(await dbOrder(id)).not.toHaveProperty("receipt");
	});

	it("rejects files over the size limit", async () => {
		const id = await newOrder();
		const big = Buffer.concat([png, Buffer.alloc(2048)]);
		const res = await upload(id, big, "grande.png", "image/png");
		expect(res.status).toBe(413);
		expect(res.body.message).toMatch(/tamaño máximo/);
		expect(receiptStorage.upload).not.toHaveBeenCalled();
	});

	it("rejects a request with no file, an empty file or the wrong field", async () => {
		const id = await newOrder();
		const none = await request(app).post(`/api/orders/${id}/receipt`).set("Cookie", s.client.cookie);
		expect(none.status).toBe(400);
		expect(none.body.message).toMatch(/receipt/);
		expect((await upload(id, Buffer.alloc(0), "vacio.png", "image/png")).status).toBe(400);
		const wrongField = await request(app)
			.post(`/api/orders/${id}/receipt`)
			.set("Cookie", s.client.cookie)
			.attach("archivo", png, { filename: "x.png", contentType: "image/png" });
		expect(wrongField.status).toBe(400);
	});

	it("does not accept a receipt once the payment is in review, approved or cancelled", async () => {
		const reviewed = await newOrder();
		await sendPng(reviewed);
		await review(reviewed, { status: "IN_REVIEW" });
		const inReview = await sendPng(reviewed);
		expect(inReview.status).toBe(409);
		expect(inReview.body.message).toMatch(/ya no se puede modificar/);

		const approved = await newOrder();
		await review(approved, { status: "APPROVED" });
		expect((await sendPng(approved)).status).toBe(409);

		const cancelled = await newOrder();
		await request(app)
			.patch(`/api/orders/${cancelled}/status`)
			.set("Cookie", s.admin.cookie)
			.send({ status: "CANCELLED" });
		expect((await sendPng(cancelled)).status).toBe(409);

		expect(cloud.files.size).toBe(1);
	});

	it("lets the customer send a new receipt after a rejection and removes the old file", async () => {
		const id = await newOrder();
		await sendPng(id);
		const firstAsset = (await dbOrder(id))?.receipt?.public_id as string;
		await review(id, { status: "REJECTED", reason: "No se ve el monto" });
		expect(await dbOrder(id)).toMatchObject({ payment_status: "REJECTED", payment_rejection_reason: "No se ve el monto" });

		const res = await upload(id, jpeg, "nuevo.jpg", "image/jpeg");
		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({ payment_status: "RECEIPT_SENT" });
		expect(res.body.receipt.mime_type).toBe("image/jpeg");
		expect(res.body).not.toHaveProperty("payment_rejection_reason");

		expect(cloud.files.has(firstAsset)).toBe(false);
		expect(cloud.files.size).toBe(1);
		const events = (await dbOrder(id))?.payment_history?.map((event) => `${event.from}>${event.to}`);
		expect(events).toEqual(["PENDING>RECEIPT_SENT", "RECEIPT_SENT>REJECTED", "REJECTED>RECEIPT_SENT"]);
	});

	it("limits how many times a receipt can be sent", async () => {
		process.env.RECEIPT_MAX_REPLACEMENTS = "1";
		const id = await newOrder();

		expect((await sendPng(id)).status).toBe(201);
		await review(id, { status: "REJECTED", reason: "Borroso" });
		expect((await sendPng(id)).status).toBe(201);
		await review(id, { status: "REJECTED", reason: "Sigue borroso" });

		const blocked = await sendPng(id);
		expect(blocked.status).toBe(409);
		expect(blocked.body.message).toMatch(/máximo de envíos/);
		expect(cloud.files.size).toBe(1);
	});

	it("does not let deleting and uploading again get around the limit", async () => {
		process.env.RECEIPT_MAX_REPLACEMENTS = "1";
		const id = await newOrder();
		for (let attempt = 0; attempt < 2; attempt++) {
			expect((await sendPng(id)).status).toBe(201);
			expect((await remove(id)).status).toBe(200);
		}
		expect((await sendPng(id)).status).toBe(409);
	});

	it("works on orders saved before the payment card (no payment_status)", async () => {
		const id = await newOrder();
		await OrderModel.collection.updateOne(
			{ _id: new Types.ObjectId(id) },
			{ $unset: { payment_status: "", payment_method: "", payment_history: "" } },
		);
		const res = await sendPng(id);
		expect(res.status).toBe(201);
		expect(res.body.payment_status).toBe("RECEIPT_SENT");
		expect((await dbOrder(id))?.payment_history?.[0]).toMatchObject({ from: "PENDING", to: "RECEIPT_SENT" });
	});

	it("answers 502 and saves nothing when Cloudinary fails", async () => {
		const id = await newOrder();
		cloud.failUpload = true;
		const res = await sendPng(id);
		expect(res.status).toBe(502);
		expect(res.body.message).toBe("No pudimos procesar el archivo. Probá de nuevo más tarde");
		expect(await dbOrder(id)).toMatchObject({ payment_status: "PENDING" });
	});

	it("removes the uploaded file when the database write fails", async () => {
		const id = await newOrder();
		vi.spyOn(OrderModel, "findOneAndUpdate").mockRejectedValueOnce(new Error("db down") as never);
		const res = await sendPng(id);
		expect(res.status).toBe(500);
		expect(res.body.message).toBe("Error interno del servidor");
		expect(cloud.files.size).toBe(0);
	});

	it("keeps the admin's decision if the payment is approved while the file uploads", async () => {
		const id = await newOrder();
		cloud.onUpload = async () => {
			await OrderModel.updateOne(
				{ _id: id },
				{ payment_status: "APPROVED", status: "PAID" },
			);
		};
		const res = await sendPng(id);
		expect(res.status).toBe(409);
		expect(await dbOrder(id)).toMatchObject({ status: "PAID", payment_status: "APPROVED" });
		expect(await dbOrder(id)).not.toHaveProperty("receipt");
		expect(cloud.files.size).toBe(0);
	});

	it("lets only one of two simultaneous uploads win", async () => {
		const id = await newOrder();
		const results = await Promise.all([sendPng(id), upload(id, jpeg, "b.jpg", "image/jpeg")]);
		expect(results.map((res) => res.status).sort()).toEqual([201, 409]);

		const saved = await dbOrder(id);
		expect(saved?.payment_history).toHaveLength(1);
		expect(cloud.files.size).toBe(1);
		expect(cloud.files.has(saved?.receipt?.public_id as string)).toBe(true);
	});
});

describe("GET /api/orders/:id/receipt", () => {
	async function orderWithReceipt() {
		const id = await newOrder();
		await sendPng(id);
		return id;
	}

	it("serves the file to the owner through the backend with safe headers", async () => {
		const id = await orderWithReceipt();
		const res = await view(id);
		expect(res.status).toBe(200);
		expect(res.headers["content-type"]).toBe("image/png");
		expect(res.headers["content-disposition"]).toBe(`inline; filename="comprobante-${id}.png"`);
		expect(res.headers["cache-control"]).toBe("private, no-store");
		expect(res.headers["x-content-type-options"]).toBe("nosniff");
		expect(Buffer.compare(res.body, png)).toBe(0);
	});

	it("serves a PDF with its own type and extension", async () => {
		const id = await newOrder();
		await upload(id, pdf, "t.pdf", "application/pdf");
		const res = await view(id);
		expect(res.headers["content-type"]).toBe("application/pdf");
		expect(res.headers["content-disposition"]).toContain(".pdf");
	});

	it("lets the Master Admin and the listed users open it", async () => {
		const id = await orderWithReceipt();
		const listedClient = await createUser(USER_ROLE.CLIENT, "otro@test.com");
		for (const who of [s.master, s.viewer, listedClient]) {
			expect((await view(id, who)).status).toBe(200);
		}
	});

	it("does not show the receipt to other customers or to plain admins", async () => {
		const id = await orderWithReceipt();
		for (const who of [s.other, s.admin]) {
			const res = await view(id, who);
			expect(res.status).toBe(403);
			expect(res.body).toEqual({ message: "No tenés acceso al comprobante de este pedido" });
		}
	});

	it("gives the same answer to someone without access whether or not there is a receipt", async () => {
		const withReceipt = await orderWithReceipt();
		const withoutReceipt = await newOrder();
		expect((await view(withReceipt, s.other)).body).toEqual((await view(withoutReceipt, s.other)).body);
	});

	it("answers 404 when an authorized user asks for an order with no receipt", async () => {
		const id = await newOrder();
		const res = await view(id);
		expect(res.status).toBe(404);
		expect(res.body.message).toBe("Este pedido no tiene comprobante");
	});

	it("answers 404 for unknown orders and 502 when Cloudinary is down", async () => {
		expect((await view(new Types.ObjectId().toString())).status).toBe(404);
		const id = await orderWithReceipt();
		cloud.failFetch = true;
		expect((await view(id)).status).toBe(502);
	});
});

describe("DELETE /api/orders/:id/receipt", () => {
	it("lets the owner take it back before the review, and the payment goes back to pending", async () => {
		const id = await newOrder();
		await sendPng(id);

		const res = await remove(id);
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({ _id: id, payment_status: "PENDING" });
		expect(res.body).not.toHaveProperty("receipt");
		expect(cloud.files.size).toBe(0);
		expect((await dbOrder(id))?.payment_history?.map((event) => `${event.from}>${event.to}`)).toEqual([
			"PENDING>RECEIPT_SENT",
			"RECEIPT_SENT>PENDING",
		]);
		expect((await remove(id)).status).toBe(404);
	});

	it("locks the owner out once the review started", async () => {
		const id = await newOrder();
		await sendPng(id);
		await review(id, { status: "IN_REVIEW" });
		expect((await remove(id)).status).toBe(409);
		expect(await dbOrder(id)).toHaveProperty("receipt");
	});

	it("lets the Master Admin delete at any time, resetting only a payment that was waiting", async () => {
		const approved = await newOrder();
		await sendPng(approved);
		await review(approved, { status: "APPROVED" });
		const byMaster = await remove(approved, s.master);
		expect(byMaster.status).toBe(200);
		expect(byMaster.body).toMatchObject({ payment_status: "APPROVED", status: "PAID" });
		expect(byMaster.body).not.toHaveProperty("receipt");

		const inReview = await newOrder();
		await sendPng(inReview);
		await review(inReview, { status: "IN_REVIEW" });
		expect((await remove(inReview, s.master)).body).toMatchObject({ payment_status: "PENDING" });
		expect(cloud.files.size).toBe(0);
	});

	it("rejects other customers, plain admins and listed viewers", async () => {
		const id = await newOrder();
		await sendPng(id);
		for (const who of [s.other, s.admin, s.viewer]) {
			expect((await remove(id, who)).status).toBe(403);
		}
		expect(await dbOrder(id)).toHaveProperty("receipt");
	});

	it("answers 404 when there is nothing to delete", async () => {
		const id = await newOrder();
		await review(id, { status: "REJECTED", reason: "Falta el comprobante" });
		expect((await remove(id, s.master)).status).toBe(404);
	});
});

describe("logs", () => {
	it("record ids and technical data only, never URLs, public_ids, names or emails", async () => {
		const info = vi.spyOn(console, "info").mockImplementation(() => {});
		const id = await newOrder();
		await upload(id, png, "mi-comprobante-secreto.png", "image/png");
		await view(id);
		await remove(id);

		const lines = info.mock.calls.map((call) => String(call[0]));
		expect(lines.map((line) => JSON.parse(line).event)).toEqual(["uploaded", "viewed", "deleted"]);
		for (const line of lines) {
			expect(line).not.toMatch(/cloudinary|public_id|doble-eje|secreto|client@test\.com|https?:/i);
		}
	});

	it("errors do not log the payload, the file name or the stack", async () => {
		const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
		const id = await newOrder();
		vi.spyOn(OrderModel, "findOneAndUpdate").mockRejectedValueOnce(new Error("db down") as never);
		await upload(id, png, "secreto.png", "image/png");

		const line = String(errorLog.mock.calls[0]?.[0]);
		expect(JSON.parse(line)).toMatchObject({ event: "upload-failed", orderId: id });
		expect(line).not.toMatch(/secreto|client@test\.com|stack/i);
	});
});
