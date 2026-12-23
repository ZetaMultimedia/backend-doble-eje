import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	connectDBMock,
	userFindByIdMock,
	userFindOneMock,
	userFindByIdAndUpdateMock,
	jwtVerifyMock,
	bcryptHashMock,
} = vi.hoisted(() => ({
	connectDBMock: vi.fn(),
	userFindByIdMock: vi.fn(),
	userFindOneMock: vi.fn(),
	userFindByIdAndUpdateMock: vi.fn(),
	jwtVerifyMock: vi.fn(),
	bcryptHashMock: vi.fn(),
}));

vi.mock("../src/config/connectDb.js", () => ({ connectDB: connectDBMock }));
vi.mock("jsonwebtoken", () => ({ default: { verify: jwtVerifyMock, sign: vi.fn() } }));
vi.mock("bcryptjs", () => ({ default: { hash: bcryptHashMock } }));
vi.mock("../src/models/user.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/user.model.js")>(
		"../src/models/user.model.js",
	);
	return {
		...actual,
		UserModel: {
			findById: userFindByIdMock,
			findOne: userFindOneMock,
			findByIdAndUpdate: userFindByIdAndUpdateMock,
		},
	};
});

import app from "../src/app.js";
import { USER_ROLE } from "../src/models/user.model.js";

const masterId = "507f1f77bcf86cd799439011";
const targetId = "507f1f77bcf86cd799439012";

function mockAuth() {
	jwtVerifyMock.mockReturnValue({ id: masterId });
}

function mockAuthLookup() {
	userFindByIdMock.mockReturnValueOnce({
		select: vi.fn().mockResolvedValue({
			_id: masterId,
			email: "master@dobleeje.com",
			role: USER_ROLE.MASTER_ADMIN,
			isActive: true,
		}),
	});
}

describe("PATCH /api/users/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.JWT_KEY = "test-secret";
		connectDBMock.mockResolvedValue(undefined);
		bcryptHashMock.mockResolvedValue("new-hash");
	});

	it("actualiza un usuario y no expone passwordHash", async () => {
		mockAuth();
		mockAuthLookup(); // auth
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "old@test.com",
				role: USER_ROLE.CLIENT,
				isActive: true,
			}),
		}); // current
		userFindOneMock.mockResolvedValue(null);
		userFindByIdAndUpdateMock.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				firstName: "Ana",
				lastName: "Nueva",
				email: "new@test.com",
				role: USER_ROLE.ADMIN,
				isActive: true,
			}),
		});

		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ lastName: "Nueva", email: "new@test.com", role: "ADMIN" });

		expect(res.status).toBe(200);
		expect(res.body.email).toBe("new@test.com");
		expect(res.body).not.toHaveProperty("passwordHash");
	});

	it("re-hashea password si se envía", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "old@test.com",
				role: USER_ROLE.CLIENT,
				isActive: true,
			}),
		});
		userFindByIdAndUpdateMock.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: targetId,
				email: "old@test.com",
				role: USER_ROLE.CLIENT,
				isActive: true,
			}),
		});

		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ password: "newpassword123" });

		expect(res.status).toBe(200);
		expect(bcryptHashMock).toHaveBeenCalledWith("newpassword123", 10);
		expect(userFindByIdAndUpdateMock).toHaveBeenCalledWith(
			targetId,
			expect.objectContaining({ passwordHash: "new-hash" }),
			expect.any(Object),
		);
	});

	it("devuelve 404 si no existe", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({ select: vi.fn().mockResolvedValue(null) });

		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ firstName: "X" });

		expect(res.status).toBe(404);
	});

	it("devuelve 409 si el email ya está en uso por otro", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({ _id: targetId, email: "old@test.com", isActive: true, role: USER_ROLE.CLIENT }),
		});
		userFindOneMock.mockReturnValue({
			select: vi.fn().mockResolvedValue({ _id: "other-id", email: "taken@test.com" }),
		});

		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ email: "taken@test.com" });

		expect(res.status).toBe(409);
	});

	it("impide que el master se desactive a sí mismo", async () => {
		mockAuth();
		// auth lookup returns master (same id as target)
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: masterId,
				email: "master@dobleeje.com",
				role: USER_ROLE.MASTER_ADMIN,
				isActive: true,
			}),
		});
		// current user lookup
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: masterId,
				email: "master@dobleeje.com",
				role: USER_ROLE.MASTER_ADMIN,
				isActive: true,
			}),
		});

		const res = await request(app)
			.patch(`/api/users/${masterId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ isActive: false });

		expect(res.status).toBe(400);
	});

	it("devuelve 400 con id inválido", async () => {
		mockAuth();
		mockAuthLookup();
		const res = await request(app)
			.patch("/api/users/bad-id")
			.set("Authorization", "Bearer valid-token")
			.send({ firstName: "X" });
		expect(res.status).toBe(400);
	});

	it("devuelve 400 si no se envía ningún campo", async () => {
		mockAuth();
		mockAuthLookup();
		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({});
		expect(res.status).toBe(400);
	});

	it("impide que el master se degrade a sí mismo", async () => {
		mockAuth();
		mockAuthLookup();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: masterId,
				email: "master@dobleeje.com",
				role: USER_ROLE.MASTER_ADMIN,
				isActive: true,
			}),
		});

		const res = await request(app)
			.patch(`/api/users/${masterId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ role: "ADMIN" });

		expect(res.status).toBe(400);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("impide degradar a otro master admin", async () => {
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
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ role: "ADMIN" });

		expect(res.status).toBe(400);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("impide desactivar a otro master admin", async () => {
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
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ isActive: false });

		expect(res.status).toBe(400);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("rechaza asignar rol MASTER_ADMIN por patch", async () => {
		mockAuth();
		mockAuthLookup();

		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ role: "MASTER_ADMIN" });

		expect(res.status).toBe(400);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("rechaza intento de modificar passwordHash directamente", async () => {
		mockAuth();
		mockAuthLookup();

		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ passwordHash: "hack" });

		expect(res.status).toBe(400);
		expect(userFindByIdAndUpdateMock).not.toHaveBeenCalled();
	});

	it("permite actualizar usuarios como admin", async () => {
		mockAuth();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: masterId,
				email: "admin@dobleeje.com",
				role: USER_ROLE.ADMIN,
				isActive: true,
			}),
		});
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
				firstName: "X",
				lastName: "Target",
				email: "target@test.com",
				role: USER_ROLE.CLIENT,
				isActive: true,
			}),
		});

		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ firstName: "X" });

		expect(res.status).toBe(200);
	});

	it("devuelve 403 para cliente", async () => {
		mockAuth();
		userFindByIdMock.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: masterId,
				email: "client@dobleeje.com",
				role: USER_ROLE.CLIENT,
				isActive: true,
			}),
		});

		const res = await request(app)
			.patch(`/api/users/${targetId}`)
			.set("Authorization", "Bearer valid-token")
			.send({ firstName: "X" });

		expect(res.status).toBe(403);
	});

	it("devuelve 401 sin sesión", async () => {
		const res = await request(app).patch(`/api/users/${targetId}`).send({ firstName: "X" });
		expect(res.status).toBe(401);
	});
});
