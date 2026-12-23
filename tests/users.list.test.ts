import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { connectDBMock, userFindMock, userCountMock, userFindByIdMock, jwtVerifyMock } =
	vi.hoisted(() => ({
		connectDBMock: vi.fn(),
		userFindMock: vi.fn(),
		userCountMock: vi.fn(),
		userFindByIdMock: vi.fn(),
		jwtVerifyMock: vi.fn(),
	}));

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: connectDBMock,
}));

vi.mock("jsonwebtoken", () => ({
	default: {
		verify: jwtVerifyMock,
		sign: vi.fn(),
	},
}));

vi.mock("../src/models/user.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/user.model.js")>(
		"../src/models/user.model.js",
	);

	const UserModel = {
		find: userFindMock,
		countDocuments: userCountMock,
		findById: userFindByIdMock,
	};

	return {
		...actual,
		UserModel,
	};
});

import app from "../src/app.js";
import { USER_ROLE } from "../src/models/user.model.js";

type AuthUser = {
	_id: string;
	email: string;
	role: USER_ROLE;
	isActive: boolean;
};

const makeAuthUser = (overrides: Partial<AuthUser> = {}): AuthUser => ({
	_id: "507f1f77bcf86cd799439011",
	email: "master@dobleeje.com",
	role: USER_ROLE.MASTER_ADMIN,
	isActive: true,
	...overrides,
});

function mockAuth(user: AuthUser | null) {
	jwtVerifyMock.mockReturnValue({ id: user?._id ?? "507f1f77bcf86cd799439099" });
	userFindByIdMock.mockReturnValue({
		select: vi.fn().mockResolvedValue(user),
	});
}

function mockUsersList(users: Array<Record<string, unknown>>, total: number) {
	const limitMock = vi.fn().mockResolvedValue(users);
	const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
	const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
	const selectMock = vi.fn().mockReturnValue({ sort: sortMock });
	userFindMock.mockReturnValue({ select: selectMock });
	userCountMock.mockResolvedValue(total);
	return { selectMock, sortMock, skipMock, limitMock };
}

describe("GET /api/users", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.JWT_KEY = "test-secret";
		connectDBMock.mockResolvedValue(undefined);
	});

	it("permite a master admin consultar usuarios con paginación", async () => {
		mockAuth(makeAuthUser());
		const users = [
			{
				_id: "u1",
				firstName: "Ana",
				lastName: "Perez",
				email: "ana@test.com",
				isActive: true,
				role: USER_ROLE.CLIENT,
			},
			{
				_id: "u2",
				firstName: "Luis",
				lastName: "Gomez",
				email: "luis@test.com",
				isActive: false,
				role: USER_ROLE.ADMIN,
			},
		];
		const chain = mockUsersList(users, 2);

		const res = await request(app)
			.get("/api/users?page=1&limit=2")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
		expect(res.body.users).toHaveLength(2);
		expect(res.body.pagination).toEqual({
			page: 1,
			limit: 2,
			total: 2,
			totalPages: 1,
		});
		expect(chain.selectMock).toHaveBeenCalledWith("-passwordHash");
		expect(chain.skipMock).toHaveBeenCalledWith(0);
		expect(chain.limitMock).toHaveBeenCalledWith(2);
		expect(JSON.stringify(res.body)).not.toContain("passwordHash");
	});

	it("permite consultar usuarios cuando el rol es admin", async () => {
		mockAuth(makeAuthUser({ role: USER_ROLE.ADMIN, email: "admin@test.com" }));
		mockUsersList([], 0);

		const res = await request(app)
			.get("/api/users")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
		expect(res.body.pagination.total).toBe(0);
	});

	it("devuelve 403 cuando el rol es cliente", async () => {
		mockAuth(makeAuthUser({ role: USER_ROLE.CLIENT, email: "client@test.com" }));

		const res = await request(app)
			.get("/api/users")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(403);
		expect(userFindMock).not.toHaveBeenCalled();
	});

	it("devuelve 401 cuando no hay sesión", async () => {
		const res = await request(app).get("/api/users");

		expect(res.status).toBe(401);
		expect(res.body.message).toMatch(/sesi[oó]n/i);
		expect(userFindMock).not.toHaveBeenCalled();
	});

	it("calcula paginación con page y limit personalizados", async () => {
		mockAuth(makeAuthUser());
		const chain = mockUsersList([], 25);

		const res = await request(app)
			.get("/api/users?page=2&limit=10")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
		expect(res.body.pagination).toEqual({
			page: 2,
			limit: 10,
			total: 25,
			totalPages: 3,
		});
		expect(chain.skipMock).toHaveBeenCalledWith(10);
		expect(chain.limitMock).toHaveBeenCalledWith(10);
	});

	it("aplica búsqueda, rol y estado antes de paginar", async () => {
		mockAuth(makeAuthUser());
		const chain = mockUsersList([], 1);

		const res = await request(app)
			.get("/api/users?page=1&limit=10&search=ana%40test.com&role=CLIENT&active=false")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
		expect(userFindMock).toHaveBeenCalledWith({
			$or: [
				{ firstName: { $regex: "ana@test\\.com", $options: "i" } },
				{ lastName: { $regex: "ana@test\\.com", $options: "i" } },
				{ email: { $regex: "ana@test\\.com", $options: "i" } },
			],
			role: USER_ROLE.CLIENT,
			isActive: false,
		});
		expect(userCountMock).toHaveBeenCalledWith(expect.objectContaining({ role: USER_ROLE.CLIENT, isActive: false }));
		expect(chain.skipMock).toHaveBeenCalledWith(0);
	});

	it("rechaza parámetros incorrectos (page no numérico)", async () => {
		mockAuth(makeAuthUser());

		const res = await request(app)
			.get("/api/users?page=abc&limit=10")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(400);
		expect(res.body.message).toMatch(/parámetros incorrectos/i);
		expect(userFindMock).not.toHaveBeenCalled();
	});

	it("rechaza parámetros fuera de rango (limit excesivo)", async () => {
		mockAuth(makeAuthUser());

		const res = await request(app)
			.get("/api/users?limit=999")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(400);
		expect(userFindMock).not.toHaveBeenCalled();
	});

	it("rechaza page menor a 1", async () => {
		mockAuth(makeAuthUser());

		const res = await request(app)
			.get("/api/users?page=0")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(400);
		expect(userFindMock).not.toHaveBeenCalled();
	});

	it("nunca expone passwordHash en la respuesta", async () => {
		mockAuth(makeAuthUser());
		mockUsersList(
			[
				{
					_id: "u1",
					firstName: "Ana",
					lastName: "Perez",
					email: "ana@test.com",
					role: USER_ROLE.CLIENT,
					isActive: true,
				},
			],
			1,
		);

		const res = await request(app)
			.get("/api/users")
			.set("Authorization", "Bearer valid-token");

		expect(res.status).toBe(200);
		const body = JSON.stringify(res.body);
		expect(body).not.toContain("passwordHash");
		expect(res.body.users[0]).not.toHaveProperty("passwordHash");
	});
});
