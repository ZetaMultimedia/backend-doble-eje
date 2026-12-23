import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { connectDBMock, userFindByIdMock, userFindByIdAndUpdateMock, jwtVerifyMock } =
	vi.hoisted(() => ({
		connectDBMock: vi.fn(),
		userFindByIdMock: vi.fn(),
		userFindByIdAndUpdateMock: vi.fn(),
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
			findByIdAndUpdate: userFindByIdAndUpdateMock,
		},
	};
});

import app from "../src/app.js";
import { USER_ROLE } from "../src/models/user.model.js";

const masterId = "507f1f77bcf86cd799439011";
const targetId = "507f1f77bcf86cd799439012";

function mockAuth(role: USER_ROLE = USER_ROLE.MASTER_ADMIN) {
	jwtVerifyMock.mockReturnValue({ id: masterId });
}

function mockAuthLookup(role: USER_ROLE = USER_ROLE.MASTER_ADMIN) {
	userFindByIdMock.mockReturnValueOnce({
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

	it("desactiva un usuario como master admin (baja lógica)", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "user@test.com",
				role: USER_ROLE.CLIENT,
				isActive: true,
			}),
		});
		userFindByIdAndUpdateMock.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "user@test.com",
				role: USER_ROLE.CLIENT,
				isActive: false,
			}),
		});

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
		expect(res.body.message).toMatch(/desactivado/i);
		expect(userFindByIdAndUpdateMock).toHaveBeenCalledWith(
			targetId,
			{ isActive: false },
			{ returnDocument: "after", runValidators: true },
		);
	});

	it("permite desactivar a otro admin", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "admin@test.com",
				role: USER_ROLE.ADMIN,
				isActive: true,
			}),
		});
		userFindByIdAndUpdateMock.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "admin@test.com",
				role: USER_ROLE.ADMIN,
				isActive: false,
			}),
		});

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
	});

	it("devuelve 404 si no existe", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue(null),
		});

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(404);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("impide que el master se elimine a sí mismo", async () => {
		mockAuth();
		mockAuthLookup();

		const res = await request(app)
			.delete(`/api/users/${masterId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(400);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("impide desactivar una cuenta Master Admin", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "othermaster@dobleeje.com",
				role: USER_ROLE.MASTER_ADMIN,
				isActive: true,
			}),
		});

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(400);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("devuelve 409 si el usuario ya está inactivo", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "user@test.com",
				role: USER_ROLE.CLIENT,
				isActive: false,
			}),
		});

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(409);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("devuelve 400 con id inválido", async () => {
		mockAuth();
		mockAuthLookup();
		const res = await request(app)
			.delete("/api/users/bad")
			.set("Authorization", "Bearer valid-token");
		expect(res.status).toBe(400);
	});

	it("permite desactivar usuarios como admin", async () => {
		mockAuth();
		mockAuthLookup(USER_ROLE.ADMIN);
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "target@test.com",
				role: USER_ROLE.CLIENT,
				isActive: true,
			}),
		});
		userFindByIdAndUpdateMock.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "target@test.com",
				role: USER_ROLE.CLIENT,
				isActive: false,
			}),
		});

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");
		expect(res.status).toBe(200);
	});

	it("devuelve 403 para cliente", async () => {
		mockAuth();
		mockAuthLookup(USER_ROLE.CLIENT);

		const res = await request(app)
			.delete(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token");
		expect(res.status).toBe(403);
	});

	it("devuelve 401 sin sesión", async () => {
		const res = await request(app).delete(`/api/users/${targetId}`);
		expect(res.status).toBe(401);
	});
});
