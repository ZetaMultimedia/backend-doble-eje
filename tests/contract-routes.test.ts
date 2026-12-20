import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findById: vi.fn().mockResolvedValue(null),
	},
}));

process.env.JWT_SECRET = "contract-test-secret";
process.env.FRONTEND_URL = "https://frontend.example.com";

const { default: app } = await import("../src/app.js");

describe("HTTP contract", () => {
	it("removes the legacy /order route and returns JSON for unknown routes", async () => {
		const res = await request(app).get("/order/me");
		expect(res.status).toBe(404);
		expect(res.headers["content-type"]).toMatch(/json/);
		expect(res.body).toEqual({ message: "Ruta no encontrada" });
	});

	it("accepts the configured frontend and rejects other origins", async () => {
		const allowed = await request(app)
			.options("/api/orders")
			.set("Origin", "https://frontend.example.com")
			.set("Access-Control-Request-Method", "POST");
		expect(allowed.headers["access-control-allow-origin"]).toBe("https://frontend.example.com");
		expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

		const denied = await request(app)
			.options("/api/orders")
			.set("Origin", "https://other.example.com")
			.set("Access-Control-Request-Method", "POST");
		expect(denied.status).toBe(403);
	});

	it("uses canonical order routes and authentication status codes", async () => {
		expect((await request(app).post("/api/orders").send({})).status).toBe(401);
		expect((await request(app).get("/api/orders").send()).status).toBe(401);
		expect((await request(app).post("/api/orders/manual").send({})).status).toBe(401);
		expect((await request(app).patch("/api/orders/no-id/status").send({})).status).toBe(401);
	});

	it("returns JSON validation errors instead of unstructured HTML", async () => {
		const res = await request(app).post("/api/contact").send({ name: "A", email: "bad" });
		expect(res.status).toBe(400);
		expect(res.headers["content-type"]).toMatch(/json/);
		expect(res.body).toMatchObject({ message: "Datos inválidos", errors: expect.any(Array) });
	});
});
