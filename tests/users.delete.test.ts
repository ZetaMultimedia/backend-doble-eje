import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { connectDBMock, userFindByIdMock, userFindByIdAndDeleteMock, jwtVerifyMock } =
	vi.hoisted(() => ({
		connectDBMock: vi.fn(),
		userFindByIdMock: vi.fn(),
		userFindByIdAndDeleteMock: vi.fn(),
		jwtVerifyMock: vi.fn(),
	}));

vi.mock("../src/config/connectDb.js", () => ({ connectDB: connectDBMock }));
vi.mock("jsonwebtoken", () => ({ default: { verify: jwtVerifyMock, sign: vi.fn() } }));
vi.mock("../src/models/user.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/user.model.js")>(
		"../src/models/user.model.js",
	);
	return {
		...actual,
		UserModel: {
			findById: userFindByIdMock,
			findByIdAndDelete: userFindByIdAndDeleteMock,
		},
	};
});

import app from "../src/app.js";
import { USER_ROLE } from "../src/models/user.model.js";

const masterId = "507f1f77bcf86cd799439011";
const targetId = "507f1f77bcf86cd799439012";

function mockAuth(role: USER_ROLE = USER_ROLE.MASTER_ADMIN) {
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

describe("DELETE /api/users/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.JWT_KEY = "test-secret";
		connectDBMock.mockResolvedValue(undefined);
	});

	it("elimina un usuario como master admin", async () => {
		mockAuth();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: masterId,
				email: "master@dobleeje.com",
				role: USER_ROLE.MASTER_ADMIN,
				isActive: true,
			}),
		});
		userFindByIdAndDeleteMock.mockReturnValue({
			select: vi.fn().mockResolvedValue({ _id: targetId, email: "x@test.com" }),
		});

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
		expect(res.body.message).toMatch(/eliminado/i);
	});

	it("devuelve 404 si no existe", async () => {
		mockAuth();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: masterId,
				email: "master@dobleeje.com",
				role: USER_ROLE.MASTER_ADMIN,
				isActive: true,
			}),
		});
		userFindByIdAndDeleteMock.mockReturnValue({ select: vi.fn().mockResolvedValue(null) });

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(404);
	});

	it("impide que el master se elimine a sí mismo", async () => {
		mockAuth();
		const res = await request(app)
			.delete(`/api/users/${masterId}`)
			.set("Authorization", "Bearer valid-token");
		expect(res.status).toBe(400);
		expect(userFindByIdAndDeleteMock).not.toHaveBeenCalled();
	});

	it("devuelve 400 con id inválido", async () => {
		mockAuth();
		const res = await request(app)
			.delete("/api/users/bad")
			.set("Authorization", "Bearer valid-token");
		expect(res.status).toBe(400);
	});

	it("devuelve 403 para admin/cliente y 401 sin sesión", async () => {
		mockAuth(USER_ROLE.ADMIN);
		const resAdmin = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");
		expect(resAdmin.status).toBe(403);

		vi.clearAllMocks();
		connectDBMock.mockResolvedValue(undefined);
		process.env.JWT_KEY = "test-secret";
		mockAuth(USER_ROLE.CLIENT);
		const resClient = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");
		expect(resClient.status).toBe(403);

		const resNoAuth = await request(app).delete(`/api/users/${targetId}`);
		expect(resNoAuth.status).toBe(401);
	});
});
