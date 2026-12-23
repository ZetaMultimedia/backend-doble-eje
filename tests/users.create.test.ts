import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	connectDBMock,
	userFindByIdMock,
	userFindOneMock,
	userCreateMock,
	jwtVerifyMock,
	bcryptHashMock,
} = vi.hoisted(() => ({
	connectDBMock: vi.fn(),
	userFindByIdMock: vi.fn(),
	userFindOneMock: vi.fn(),
	userCreateMock: vi.fn(),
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
			create: userCreateMock,
		},
	};
});

import app from "../src/app.js";
import { USER_ROLE } from "../src/models/user.model.js";

const masterId = "507f1f77bcf86cd799439011";
const newId = "507f1f77bcf86cd799439099";

function mockAuth(role: USER_ROLE = USER_ROLE.MASTER_ADMIN) {
	jwtVerifyMock.mockReturnValue({ id: masterId });
	// default auth lookup
	userFindByIdMock.mockReturnValue({
		select: vi.fn().mockResolvedValue({
			_id: masterId,
			email: "master@dobleeje.com",
			role,
			isActive: true,
		}),
	});
}

const validBody = {
	firstName: "Ana",
	lastName: "Perez",
	email: "ana@test.com",
	password: "password123",
	role: "CLIENT",
	isActive: true,
};

describe("POST /api/users", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.JWT_KEY = "test-secret";
		connectDBMock.mockResolvedValue(undefined);
		bcryptHashMock.mockResolvedValue("hashed-password");
	});

	it("crea un usuario como master admin y no devuelve passwordHash", async () => {
		mockAuth();
		// findByEmail -> null, create -> doc, findById(select) -> safe user
		userFindOneMock.mockResolvedValue(null);
		userCreateMock.mockResolvedValue({ _id: newId });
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
					_id: newId,
					firstName: "Ana",
					lastName: "Perez",
					email: "ana@test.com",
					role: USER_ROLE.CLIENT,
					isActive: true,
				}),
			});

		const res = await request(app)
			.post("/api/users")
			.set("Authorization", "Bearer valid-token")
			.send(validBody);

		expect(res.status).toBe(201);
		expect(res.body.email).toBe("ana@test.com");
		expect(res.body).not.toHaveProperty("passwordHash");
		expect(bcryptHashMock).toHaveBeenCalledWith("password123", 10);
		expect(userCreateMock).toHaveBeenCalledWith(
			expect.objectContaining({
				email: "ana@test.com",
				passwordHash: "hashed-password",
			}),
		);
	});

	it("devuelve 409 si el email ya existe", async () => {
		mockAuth();
		userFindOneMock.mockReturnValue({
			select: vi.fn().mockResolvedValue({ _id: "other", email: "ana@test.com" }),
		});

		const res = await request(app)
			.post("/api/users")
			.set("Authorization", "Bearer valid-token")
			.send(validBody);

		expect(res.status).toBe(409);
		expect(userCreateMock).not.toHaveBeenCalled();
	});

	it("devuelve 400 si el body es inválido", async () => {
		mockAuth();
		const res = await request(app)
			.post("/api/users")
			.set("Authorization", "Bearer valid-token")
			.send({ firstName: "", email: "nope", password: "123" });

		expect(res.status).toBe(400);
	});

	it("permite crear usuarios como admin", async () => {
		mockAuth(USER_ROLE.ADMIN);
		userFindOneMock.mockResolvedValue(null);
		userCreateMock.mockResolvedValue({ _id: newId });
		userFindByIdMock
			.mockReturnValueOnce({
				select: vi.fn().mockResolvedValue({
					_id: masterId,
					email: "admin@dobleeje.com",
					role: USER_ROLE.ADMIN,
					isActive: true,
				}),
			})
			.mockReturnValueOnce({
			select: vi.fn().mockResolvedValue({
				_id: newId,
				firstName: "Ana",
				lastName: "Perez",
				email: "ana@test.com",
				role: USER_ROLE.CLIENT,
				isActive: true,
			}),
			});
		const res = await request(app)
			.post("/api/users")
			.set("Authorization", "Bearer valid-token")
			.send(validBody);
		expect(res.status).toBe(201);
	});

	it("devuelve 403 para cliente", async () => {
		mockAuth(USER_ROLE.CLIENT);
		const res = await request(app)
			.post("/api/users")
			.set("Authorization", "Bearer valid-token")
			.send(validBody);
		expect(res.status).toBe(403);
	});

	it("devuelve 401 sin sesión", async () => {
		const res = await request(app).post("/api/users").send(validBody);
		expect(res.status).toBe(401);
	});

	it("rechaza crear un usuario con rol MASTER_ADMIN", async () => {
		mockAuth();
		const res = await request(app)
			.post("/api/users")
			.set("Authorization", "Bearer valid-token")
			.send({ ...validBody, role: "MASTER_ADMIN" });

		expect(res.status).toBe(400);
		expect(userCreateMock).not.toHaveBeenCalled();
	});

	it("rechaza password demasiado larga", async () => {
		mockAuth();
		const res = await request(app)
			.post("/api/users")
			.set("Authorization", "Bearer valid-token")
			.send({ ...validBody, password: "a".repeat(129) });

		expect(res.status).toBe(400);
		expect(userCreateMock).not.toHaveBeenCalled();
	});

});
