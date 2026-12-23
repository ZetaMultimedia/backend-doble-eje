import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { connectDBMock, userFindByIdMock, jwtVerifyMock } = vi.hoisted(() => ({
	connectDBMock: vi.fn(),
	userFindByIdMock: vi.fn(),
	jwtVerifyMock: vi.fn(),
}));

vi.mock("../src/config/connectDb.js", () => ({ connectDB: connectDBMock }));
vi.mock("jsonwebtoken", () => ({ default: { verify: jwtVerifyMock, sign: vi.fn() } }));
vi.mock("../src/models/user.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/user.model.js")>(
		"../src/models/user.model.js",
	);
	return { ...actual, UserModel: { findById: userFindByIdMock } };
});

import app from "../src/app.js";
import { USER_ROLE } from "../src/models/user.model.js";

const masterId = "507f1f77bcf86cd799439011";
const targetId = "507f1f77bcf86cd799439012";

function mockAuth(role: USER_ROLE) {
	jwtVerifyMock.mockReturnValue({ id: masterId });
	userFindByIdMock.mockReturnValue({
		select: vi.fn().mockResolvedValue({
			_id: masterId,
			email: "master@dobleeje.com",
			role,
			isActive: true,
		}),
	});
}

function mockFindByIdResult(value: unknown) {
	const select = vi.fn().mockResolvedValue(value);
	userFindByIdMock.mockReturnValueOnce({
		select: vi.fn().mockResolvedValue({
			_id: masterId,
			email: "master@dobleeje.com",
			role: USER_ROLE.MASTER_ADMIN,
			isActive: true,
		}),
	});
	userFindByIdMock.mockReturnValueOnce({ select });
	return select;
}

describe("GET /api/users/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.JWT_KEY = "test-secret";
		connectDBMock.mockResolvedValue(undefined);
	});

	it("permite a master admin obtener un usuario por id", async () => {
		mockAuth(USER_ROLE.MASTER_ADMIN);
		// first call: auth lookup, second: actual getById
		userFindByIdMock.mockReset();
		userFindByIdMock
			.mockReturnValueOnce({
				select: vi.fn().mockResolvedValue({
					_id: masterId,
					email: "master@dobleeje.com",
					role: USER_ROLE.MASTER_ADMIN,
					isActive: true,
				}),
			})
			.mockReturnValueOnce({
				select: vi.fn().mockResolvedValue({
					_id: targetId,
					firstName: "Ana",
					lastName: "Perez",
					email: "ana@test.com",
					role: USER_ROLE.CLIENT,
					isActive: true,
				}),
			});

		const res = await request(app)
			.get(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
		expect(res.body.email).toBe("ana@test.com");
		expect(res.body).not.toHaveProperty("passwordHash");
	});

	it("devuelve 404 si el usuario no existe", async () => {
		mockAuth(USER_ROLE.MASTER_ADMIN);
		userFindByIdMock.mockReset();
		userFindByIdMock
			.mockReturnValueOnce({
				select: vi.fn().mockResolvedValue({
					_id: masterId,
					email: "master@dobleeje.com",
					role: USER_ROLE.MASTER_ADMIN,
					isActive: true,
				}),
			})
			.mockReturnValueOnce({ select: vi.fn().mockResolvedValue(null) });

		const res = await request(app)
			.get(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(404);
	});

	it("devuelve 400 si el id es inválido", async () => {
		mockAuth(USER_ROLE.MASTER_ADMIN);
		const res = await request(app)
			.get("/api/users/invalid-id")
			.set("Authorization", "Bearer valid-token");
		expect(res.status).toBe(400);
	});

	it("permite a admin obtener un usuario por id", async () => {
		mockAuth(USER_ROLE.ADMIN);
		const res = await request(app)
			.get(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");
		expect(res.status).toBe(200);
	});

	it("devuelve 403 para cliente", async () => {
		mockAuth(USER_ROLE.CLIENT);
		const res = await request(app)
			.get(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");
		expect(res.status).toBe(403);
	});

	it("devuelve 401 sin sesión", async () => {
		const res = await request(app).get(`/api/users/${targetId}`);
		expect(res.status).toBe(401);
	});
});
