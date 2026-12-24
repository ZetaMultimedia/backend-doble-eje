import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// No real database: connectDB, the user service (used by requireAuth) and the
// inquiry service are replaced by in-memory stores.
interface StoredInquiry {
	_id: string;
	name: string;
	lastName: string;
	dni: string;
	address: string;
	email: string;
	phone?: string;
	type: string;
	preferredDate?: Date;
	preferredTime?: string;
	scheduledVisitAt?: Date;
	message: string;
	userId?: string;
	attachments: object[];
	status: string;
	notes: string;
	createdAt: Date;
}

const db = vi.hoisted(() => ({
	users: [] as { _id: string; email: string; role: string; active: boolean }[],
	inquiries: [] as StoredInquiry[],
	nextId: 1,
}));
const attachmentStorage = vi.hoisted(() => ({
	upload: vi.fn(),
	remove: vi.fn(),
	fetch: vi.fn(),
}));

const newId = () => String(db.nextId++).padStart(24, "a");

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findByEmail: async () => null,
		findById: async (id: string) => db.users.find((user) => user._id === id) ?? null,
		create: async () => null,
	},
}));

vi.mock("../src/services/inquiry.service.js", () => ({
	inquiryServices: {
		create: async (inquiry: Omit<StoredInquiry, "_id" | "status" | "notes" | "createdAt">) => {
			const created = {
				...inquiry,
				_id: newId(),
				status: "NEW",
				notes: "",
				createdAt: new Date(Date.now() + db.nextId),
			};
			db.inquiries.push(created);
			return created;
		},
		list: async ({
			filter,
			skip,
			limit,
		}: {
			filter: { status?: string; type?: string };
			skip: number;
			limit: number;
		}) => {
			const matches = db.inquiries
				.filter(
					(inquiry) =>
						(!filter.status || inquiry.status === filter.status) &&
						(!filter.type || inquiry.type === filter.type),
				)
				.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
			return { items: matches.slice(skip, skip + limit), total: matches.length };
		},
		findById: async (id: string) => db.inquiries.find((inquiry) => inquiry._id === id) ?? null,
		update: async (id: string, changes: Partial<StoredInquiry>) => {
			const inquiry = db.inquiries.find((stored) => stored._id === id);
			if (!inquiry) return null;
			const { scheduledVisitAt, ...rest } = changes as Partial<StoredInquiry> & {
				scheduledVisitAt?: Date | null;
			};
			Object.assign(inquiry, rest);
			if (scheduledVisitAt === null) delete inquiry.scheduledVisitAt;
			else if (scheduledVisitAt !== undefined) inquiry.scheduledVisitAt = scheduledVisitAt;
			return inquiry;
		},
	},
}));

vi.mock("../src/services/inquiryAttachmentStorage.service.js", () => ({
	inquiryAttachmentStorage: attachmentStorage,
}));

process.env.JWT_SECRET = "test-secret";
process.env.JWT_EXPIRES_IN = "1h";
// High enough for this file; the limit itself is tested in contact.rateLimit.test.ts.
process.env.CONTACT_RATE_LIMIT_MAX = "1000";

const { default: app } = await import("../src/app.js");
const { USER_ROLE } = await import("../src/models/user.model.js");
const { signAccessToken } = await import("../src/utils/token.js");

function sessionFor(role: (typeof USER_ROLE)[keyof typeof USER_ROLE]) {
	const id = newId();
	db.users.push({ _id: id, email: `${role}@test.com`, role, active: true });
	const { token } = signAccessToken({ id, role });
	return `access_token=${token}`;
}

function inDays(days: number) {
	const date = new Date();
	date.setDate(date.getDate() + days);
	return date.toISOString().slice(0, 10);
}

const validInquiry = {
	name: "Ana Gómez",
	lastName: "Pérez",
	dni: "30123456",
	address: "Av. Siempre Viva 123",
	email: "Ana@Test.com",
	message: "Quisiera saber si tienen amoladoras de 115 mm en stock.",
};

const fields = (res: { body: { errors?: { field: string }[] } }) =>
	(res.body.errors ?? []).map((error) => error.field);

beforeEach(() => {
	db.users.length = 0;
	db.inquiries.length = 0;
	db.nextId = 1;
	attachmentStorage.upload.mockImplementation(
		async (file: { displayName: string; size: number; mimetype: string; resourceType: "image" | "raw" }) => ({
			displayName: file.displayName,
			bytes: file.size,
			mimeType: file.mimetype,
			publicId: `test/${file.displayName}`,
			resourceType: file.resourceType,
		}),
	);
	attachmentStorage.remove.mockResolvedValue(undefined);
	attachmentStorage.fetch.mockResolvedValue(Buffer.from("attachment"));
	attachmentStorage.fetch.mockClear();
});

describe("POST /api/contact", () => {
	it("saves a general inquiry without a session and answers only the id", async () => {
		const res = await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, name: "  Ana Gómez  " });

		expect(res.status).toBe(201);
		expect(res.body).toEqual({
			message: "Recibimos tu consulta. Te vamos a contactar a la brevedad.",
			id: db.inquiries[0]._id,
		});
		expect(db.inquiries[0]).toMatchObject({
			name: "Ana Gómez",
			email: "ana@test.com",
			type: "GENERAL",
			status: "NEW",
			notes: "",
		});
	});

	it("does not persist availability windows on a general inquiry", async () => {
		const res = await request(app)
			.post("/api/contact")
			.send({
				...validInquiry,
				availabilityWindows: [{ date: inDays(2), timeFrom: "09:00", timeTo: "12:00" }],
			});

		expect(res.status).toBe(201);
		expect(db.inquiries[0].availabilityWindows).toEqual([]);
	});

	it("rejects attachments from anonymous users", async () => {
		const res = await request(app)
			.post("/api/contact")
			.field(validInquiry)
			.attach("attachments", Buffer.from("%PDF-test"), {
				filename: "document.pdf",
				contentType: "application/pdf",
			});

		expect(res.status).toBe(401);
		expect(db.inquiries).toHaveLength(0);
	});

	it("persists the authenticated owner and two attachments", async () => {
		const cookie = sessionFor(USER_ROLE.CLIENT);
		const res = await request(app)
			.post("/api/contact")
			.set("Cookie", cookie)
			.field(validInquiry)
			.attach("attachments", Buffer.from("%PDF-one"), {
				filename: "one.pdf",
				contentType: "application/pdf",
			})
			.attach("attachments", Buffer.from("%PDF-two"), {
				filename: "two.pdf",
				contentType: "application/pdf",
			});

		expect(res.status).toBe(201);
		expect(db.inquiries[0].userId).toBeDefined();
		expect(db.inquiries[0].attachments).toHaveLength(2);
	});

	it("returns 400 for an unsupported attachment type", async () => {
		const res = await request(app)
			.post("/api/contact")
			.set("Cookie", sessionFor(USER_ROLE.CLIENT))
			.field(validInquiry)
			.attach("attachments", Buffer.from("plain text"), {
				filename: "notes.txt",
				contentType: "text/plain",
			});

		expect(res.status).toBe(400);
		expect(res.body.message).toBe("Archivo adjunto inválido");
	});

	it("returns 400 when more than two attachments are sent", async () => {
		const agent = request(app).post("/api/contact").set("Cookie", sessionFor(USER_ROLE.CLIENT));
		const res = await agent
			.field(validInquiry)
			.attach("attachments", Buffer.from("%PDF-one"), {
				filename: "one.pdf",
				contentType: "application/pdf",
			})
			.attach("attachments", Buffer.from("%PDF-two"), {
				filename: "two.pdf",
				contentType: "application/pdf",
			})
			.attach("attachments", Buffer.from("%PDF-three"), {
				filename: "three.pdf",
				contentType: "application/pdf",
			});

		expect(res.status).toBe(400);
	});

	it("returns 500 when attachment storage fails", async () => {
		attachmentStorage.upload.mockRejectedValue(new Error("INQUIRY-ATTACHMENT-STORAGE-UNAVAILABLE"));
		const res = await request(app)
			.post("/api/contact")
			.set("Cookie", sessionFor(USER_ROLE.CLIENT))
			.field(validInquiry)
			.attach("attachments", Buffer.from("%PDF-test"), {
				filename: "document.pdf",
				contentType: "application/pdf",
			});

		expect(res.status).toBe(500);
		expect(res.body.message).toBe("Error interno del servidor");
	});

	it("lets only the inquiry owner and admins retrieve an attachment", async () => {
		const ownerCookie = sessionFor(USER_ROLE.CLIENT);
		const created = await request(app)
			.post("/api/contact")
			.set("Cookie", ownerCookie)
			.field(validInquiry)
			.attach("attachments", Buffer.from("%PDF-test"), {
				filename: "documento.pdf",
				contentType: "application/pdf",
			});
		const inquiryId = db.inquiries[0]._id;
		const owner = await request(app)
			.get(`/api/contact/${inquiryId}/attachments/0`)
			.set("Cookie", ownerCookie);
		expect(created.status).toBe(201);
		expect(owner.status).toBe(200);
		expect(owner.body.toString()).toBe("attachment");
		expect(owner.headers["content-disposition"]).toContain("documento.pdf");
		expect(owner.headers["content-type"]).toMatch(/^application\/pdf/);

		const otherClient = await request(app)
			.get(`/api/contact/${inquiryId}/attachments/0`)
			.set("Cookie", sessionFor(USER_ROLE.CLIENT));
		expect(otherClient.status).toBe(404);
		expect(attachmentStorage.fetch).toHaveBeenCalledTimes(1);

		const admin = await request(app)
			.get(`/api/contact/${inquiryId}/attachments/0`)
			.set("Cookie", sessionFor(USER_ROLE.ADMIN));
		expect(admin.status).toBe(200);
		expect(attachmentStorage.fetch).toHaveBeenCalledTimes(2);

		const invalidIndex = await request(app)
			.get(`/api/contact/${inquiryId}/attachments/1`)
			.set("Cookie", ownerCookie);
		expect(invalidIndex.status).toBe(404);
		expect(attachmentStorage.fetch).toHaveBeenCalledTimes(2);

		const anonymous = await request(app).get(`/api/contact/${inquiryId}/attachments/0`);
		expect(anonymous.status).toBe(401);
		expect(attachmentStorage.fetch).toHaveBeenCalledTimes(2);

		const malformedId = await request(app)
			.get("/api/contact/not-an-id/attachments/0")
			.set("Cookie", ownerCookie);
		expect(malformedId.status).toBe(400);
		expect(attachmentStorage.fetch).toHaveBeenCalledTimes(2);

		for (const malformedIndex of [" ", "0x0", "1.0", "-1"]) {
			const response = await request(app)
				.get(`/api/contact/${inquiryId}/attachments/${encodeURIComponent(malformedIndex)}`)
				.set("Cookie", ownerCookie);
			expect(response.status).toBe(404);
		}
		expect(attachmentStorage.fetch).toHaveBeenCalledTimes(2);
	});

	it("saves a visit request with phone, date and time", async () => {
		const date = inDays(2);
		const res = await request(app)
			.post("/api/contact")
			.send({
					...validInquiry,
					type: "VISIT",
					phone: "+54 381 555-1234",
					preferredDate: date,
					preferredTime: "Por la mañana",
					availabilityWindows: [
					{ date, timeFrom: "09:00", timeTo: "12:00" },
					{ date: inDays(4), timeFrom: "14:00", timeTo: "17:00" },
				],
			});

		expect(res.status).toBe(201);
		expect(db.inquiries[0]).toMatchObject({
			type: "VISIT",
			phone: "+54 381 555-1234",
			preferredDate: expect.any(Date),
			preferredTime: "Por la mañana",
		});
		expect(db.inquiries[0].availabilityWindows).toHaveLength(2);
		expect(db.inquiries[0].availabilityWindows[0]).toMatchObject({
			timeFrom: "09:00",
			timeTo: "12:00",
		});
	});

	it("accepts reusable Monday-to-Saturday availability without specific dates", async () => {
		const res = await request(app)
			.post("/api/contact")
			.send({
				...validInquiry,
				type: "VISIT",
				phone: "3815551234",
				availabilityWeekdays: [1, 3, 6],
			});

		expect(res.status).toBe(201);
		expect(db.inquiries[0].availabilityWeekdays).toEqual([1, 3, 6]);
		expect(db.inquiries[0].availabilityWindows).toEqual([]);
	});

	it("rejects Sunday in reusable availability", async () => {
		const res = await request(app)
			.post("/api/contact")
			.send({
				...validInquiry,
				type: "VISIT",
				phone: "3815551234",
				availabilityWeekdays: [0],
			});

		expect(res.status).toBe(400);
		expect(fields(res)).toContain("availabilityWeekdays");
	});

	it("requires availability windows for visit inquiries", async () => {
		const res = await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, type: "VISIT", phone: "3815551234" });

		expect(res.status).toBe(400);
		expect(fields(res)).toContain("availabilityWindows");
	});

	it("rejects visit windows before the two-day minimum", async () => {
		const res = await request(app)
			.post("/api/contact")
			.send({
				...validInquiry,
				type: "VISIT",
				phone: "3815551234",
				availabilityWindows: [{ date: inDays(1), timeFrom: "09:00", timeTo: "12:00" }],
			});

		expect(res.status).toBe(400);
		expect(fields(res)).toContain("availabilityWindows");
	});

	it("rejects invalid, duplicate, and excessive availability windows", async () => {
		const base = { ...validInquiry, type: "VISIT", phone: "3815551234" };
		const invalidRange = await request(app)
			.post("/api/contact")
			.send({
				...base,
				availabilityWindows: [{ date: inDays(2), timeFrom: "12:00", timeTo: "09:00" }],
			});
		expect(invalidRange.status).toBe(400);

		const duplicate = await request(app)
			.post("/api/contact")
			.send({
				...base,
				availabilityWindows: [
					{ date: inDays(2), timeFrom: "09:00", timeTo: "12:00" },
					{ date: inDays(2), timeFrom: "09:00", timeTo: "12:00" },
				],
			});
		expect(duplicate.status).toBe(400);

		const excessive = await request(app)
			.post("/api/contact")
			.send({
				...base,
				availabilityWindows: Array.from({ length: 6 }, (_, index) => ({
					date: inDays(index + 2),
					timeFrom: "09:00",
					timeTo: "12:00",
				})),
			});
		expect(excessive.status).toBe(400);

		const unknownKey = await request(app)
			.post("/api/contact")
			.send({
				...base,
				availabilityWindows: [
					{ date: inDays(2), timeFrom: "09:00", timeTo: "12:00", unexpected: true },
				],
			});
		expect(unknownKey.status).toBe(400);
	});

	it("ignores status and notes sent by the form", async () => {
		await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, status: "CLOSED", notes: "hack" });

		expect(db.inquiries[0]).toMatchObject({ status: "NEW", notes: "" });
	});

	it("returns 400 with the invalid fields", async () => {
		const res = await request(app)
			.post("/api/contact")
			.send({ name: "A", email: "no-es-email", message: "corto", type: "OTRO" });

		expect(res.status).toBe(400);
		expect(fields(res)).toEqual(expect.arrayContaining(["name", "email", "message", "type"]));
		expect(db.inquiries).toHaveLength(0);
	});

	it("requires a valid phone to request a visit", async () => {
		const withoutPhone = await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, type: "VISIT" });
		expect(withoutPhone.status).toBe(400);
		expect(fields(withoutPhone)).toContain("phone");

		const badPhone = await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, phone: "llamame" });
		expect(badPhone.status).toBe(400);
		expect(fields(badPhone)).toContain("phone");
		expect(db.inquiries).toHaveLength(0);
	});

	it("rejects a past or malformed preferred date", async () => {
		const past = await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, preferredDate: "2020-01-01" });
		expect(past.status).toBe(400);
		expect(fields(past)).toContain("preferredDate");

		const malformed = await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, preferredDate: "mañana" });
		expect(malformed.status).toBe(400);
	});

	it("rejects the request when the hidden honeypot field is filled", async () => {
		const res = await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, website: "http://spam.example" });

		expect(res.status).toBe(400);
		expect(db.inquiries).toHaveLength(0);
	});

	it("removes control characters but keeps new lines in the message", async () => {
		await request(app)
			.post("/api/contact")
			.send({ ...validInquiry, message: "Hola\u0000 equipo,\nnecesito un presupuesto." });

		expect(db.inquiries[0].message).toBe("Hola equipo,\nnecesito un presupuesto.");
	});
});

describe("Admin endpoints", () => {
	async function seed() {
		await request(app).post("/api/contact").send(validInquiry);
		await request(app)
			.post("/api/contact")
			.send({
				...validInquiry,
				type: "VISIT",
				phone: "3815551234",
				availabilityWindows: [{ date: inDays(2), timeFrom: "09:00", timeTo: "12:00" }],
			});
		await request(app).post("/api/contact").send({ ...validInquiry, name: "Luis Pérez" });
	}

	it("only lets Admin and Master Admin read inquiries", async () => {
		await seed();
		expect((await request(app).get("/api/contact")).status).toBe(401);
		expect(
			(await request(app).get("/api/contact").set("Cookie", sessionFor(USER_ROLE.CLIENT))).status,
		).toBe(403);
		expect(
			(await request(app).get("/api/contact").set("Cookie", sessionFor(USER_ROLE.ADMIN))).status,
		).toBe(200);
		expect(
			(await request(app).get("/api/contact").set("Cookie", sessionFor(USER_ROLE.MASTER_ADMIN)))
				.status,
		).toBe(200);
	});

	it("lists newest first with pagination and filters", async () => {
		await seed();
		const admin = sessionFor(USER_ROLE.ADMIN);

		const all = await request(app).get("/api/contact?limit=2").set("Cookie", admin);
		expect(all.body).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
		expect(all.body.items[0].name).toBe("Luis Pérez");

		const visits = await request(app).get("/api/contact?type=VISIT").set("Cookie", admin);
		expect(visits.body.total).toBe(1);
		expect(visits.body.items[0].type).toBe("VISIT");

		const invalid = await request(app).get("/api/contact?status=PERDIDA").set("Cookie", admin);
		expect(invalid.status).toBe(400);
	});

	it("gets one inquiry and answers 404 or 400 when needed", async () => {
		await seed();
		const admin = sessionFor(USER_ROLE.ADMIN);
		const id = db.inquiries[0]._id;

		const found = await request(app).get(`/api/contact/${id}`).set("Cookie", admin);
		expect(found.status).toBe(200);
		expect(found.body._id).toBe(id);

		expect(
			(await request(app).get(`/api/contact/${"f".repeat(24)}`).set("Cookie", admin)).status,
		).toBe(404);
		expect((await request(app).get("/api/contact/no-es-id").set("Cookie", admin)).status).toBe(400);
	});

	it("changes the status and internal notes", async () => {
		await seed();
		const admin = sessionFor(USER_ROLE.ADMIN);
		const id = db.inquiries[1]._id;

		const res = await request(app)
			.patch(`/api/contact/${id}`)
			.set("Cookie", admin)
			.send({ status: "VISIT_SCHEDULED", notes: "Visita el martes a las 10" });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({
			status: "VISIT_SCHEDULED",
			notes: "Visita el martes a las 10",
		});

		const filtered = await request(app)
			.get("/api/contact?status=VISIT_SCHEDULED")
			.set("Cookie", admin);
		expect(filtered.body.total).toBe(1);
	});

	it("saves and updates the scheduled visit date", async () => {
		await seed();
		const admin = sessionFor(USER_ROLE.ADMIN);
		const id = db.inquiries[1]._id;
		const scheduledVisitAt = new Date(Date.now() + 12 * 24 * 60 * 60 * 1000).toISOString();
		const updatedScheduledVisitAt = new Date(Date.now() + 13 * 24 * 60 * 60 * 1000).toISOString();

		const res = await request(app)
			.patch(`/api/contact/${id}`)
			.set("Cookie", admin)
			.send({ scheduledVisitAt, status: "VISIT_SCHEDULED" });
		expect(res.status).toBe(200);
		expect(res.body.status).toBe("VISIT_SCHEDULED");
		expect(new Date(res.body.scheduledVisitAt).toISOString()).toBe(scheduledVisitAt);
		expect(db.inquiries.find((inquiry) => inquiry._id === id)?.scheduledVisitAt?.toISOString()).toBe(
			scheduledVisitAt,
		);

		const updated = await request(app)
			.patch(`/api/contact/${id}`)
			.set("Cookie", admin)
			.send({ scheduledVisitAt: updatedScheduledVisitAt });
		expect(updated.status).toBe(200);
		expect(new Date(updated.body.scheduledVisitAt).toISOString()).toBe(updatedScheduledVisitAt);
	});

	it("clears the scheduled visit date with null", async () => {
		await seed();
		const admin = sessionFor(USER_ROLE.ADMIN);
		const id = db.inquiries[1]._id;

		await request(app)
			.patch(`/api/contact/${id}`)
			.set("Cookie", admin)
			.send({ scheduledVisitAt: new Date(Date.now() + 12 * 24 * 60 * 60 * 1000).toISOString() });

		const cleared = await request(app)
			.patch(`/api/contact/${id}`)
			.set("Cookie", admin)
			.send({ scheduledVisitAt: null });

		expect(cleared.status).toBe(200);
		expect(cleared.body.scheduledVisitAt).toBeUndefined();
		expect(db.inquiries.find((inquiry) => inquiry._id === id)?.scheduledVisitAt).toBeUndefined();

		const found = await request(app).get(`/api/contact/${id}`).set("Cookie", admin);
		expect(found.body.scheduledVisitAt).toBeUndefined();
	});

	it("rejects an invalid scheduled visit date", async () => {
		await seed();
		const admin = sessionFor(USER_ROLE.ADMIN);
		const id = db.inquiries[0]._id;

		const res = await request(app)
			.patch(`/api/contact/${id}`)
			.set("Cookie", admin)
			.send({ scheduledVisitAt: "mañana a las 10" });

		expect(res.status).toBe(400);
		expect(fields(res)).toContain("scheduledVisitAt");
		expect(db.inquiries[0].scheduledVisitAt).toBeUndefined();
	});

	it("rejects an invalid or empty update, and clients", async () => {
		await seed();
		const id = db.inquiries[0]._id;
		const admin = sessionFor(USER_ROLE.ADMIN);

		const badStatus = await request(app)
			.patch(`/api/contact/${id}`)
			.set("Cookie", admin)
			.send({ status: "PERDIDA" });
		expect(badStatus.status).toBe(400);

		const empty = await request(app).patch(`/api/contact/${id}`).set("Cookie", admin).send({});
		expect(empty.status).toBe(400);

		const asClient = await request(app)
			.patch(`/api/contact/${id}`)
			.set("Cookie", sessionFor(USER_ROLE.CLIENT))
			.send({ status: "CLOSED" });
		expect(asClient.status).toBe(403);
		expect(db.inquiries[0].status).toBe("NEW");

		const missing = await request(app)
			.patch(`/api/contact/${"f".repeat(24)}`)
			.set("Cookie", admin)
			.send({ status: "CLOSED" });
		expect(missing.status).toBe(404);
	});
});
