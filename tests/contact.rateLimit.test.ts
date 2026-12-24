import request from "supertest";
import { describe, expect, it, vi } from "vitest";

// Separate file so the low limit does not affect the other contact tests.
vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/inquiry.service.js", () => ({
	inquiryServices: {
		create: async (inquiry: object) => ({ ...inquiry, _id: "a".repeat(24) }),
	},
}));

process.env.JWT_SECRET = "test-secret";
process.env.CONTACT_RATE_LIMIT_MAX = "2";

const { default: app } = await import("../src/app.js");

const validInquiry = {
	name: "Ana Gómez",
	lastName: "Pérez",
	dni: "30123456",
	address: "Av. Siempre Viva 123",
	email: "ana@test.com",
	message: "Quisiera saber si tienen amoladoras de 115 mm en stock.",
};

describe("POST /api/contact rate limit", () => {
	it("answers 429 after too many inquiries from the same IP", async () => {
		expect((await request(app).post("/api/contact").send(validInquiry)).status).toBe(201);
		expect((await request(app).post("/api/contact").send(validInquiry)).status).toBe(201);

		const blocked = await request(app).post("/api/contact").send(validInquiry);
		expect(blocked.status).toBe(429);
		expect(blocked.body.message).toBe("Enviaste demasiadas consultas. Probá de nuevo más tarde.");
	});
});
