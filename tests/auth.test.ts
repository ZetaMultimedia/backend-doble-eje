import express from "express";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The tests run without a real database: connectDB and the user service are
// replaced by an in-memory store.
interface StoredUser {
	_id: string;
	name: string;
	lastname: string;
	email: string;
	passwordHash: string;
	active: boolean;
	isActive?: boolean;
	role: string;
}

const store = vi.hoisted(() => ({ users: [] as StoredUser[], nextId: 1 }));

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findByEmail: async (email: string) =>
			store.users.find((user) => user.email === email) ?? null,
		findById: async (id: string) => {
			const user = store.users.find((stored) => stored._id === id);
			if (!user) return null;
			const { passwordHash: _omit, ...rest } = user;
			return rest;
		},
		create: async (user: Omit<StoredUser, "_id">) => {
			const created = { ...user, _id: String(store.nextId++).padStart(24, "0") };
			store.users.push(created);
			return created;
		},
	},
}));

process.env.JWT_SECRET = "test-secret";
process.env.JWT_EXPIRES_IN = "1h";
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.MASTER_ADMIN_EMAIL = "Master@DobleEje.com";
process.env.MASTER_ADMIN_PASSWORD = "master-password";

const { default: app } = await import("../src/app.js");
const { USER_ROLE } = await import("../src/models/user.model.js");
const { ADMIN_ROLES, requireAuth, requireRoles } = await import(
	"../src/middleware/auth.middleware.js"
);
const { createAuthRateLimiter } = await import("../src/middleware/security.js");
const { seedMasterAdmin } = await import("../src/utils/seedMasterAdmin.js");

const newUser = {
	name: "Ana",
	lastname: "García",
	email: "Ana@Example.com",
	password: "supersecret",
};

function sessionCookie(res: request.Response) {
	const cookies = ([] as string[]).concat(res.headers["set-cookie"] ?? []);
	return cookies.find((cookie) => cookie.startsWith("access_token="));
}

beforeEach(() => {
	store.users.length = 0;
	store.nextId = 1;
});

describe("POST /api/auth/register", () => {
	it("creates a pending client without a session cookie and hides the password", async () => {
		const res = await request(app).post("/api/auth/register").send(newUser);

		expect(res.status).toBe(201);
		expect(res.body.user).toMatchObject({
			name: "Ana",
			email: "ana@example.com",
			role: USER_ROLE.CLIENT,
			active: false,
		});
		expect(JSON.stringify(res.body)).not.toContain("passwordHash");
		expect(store.users[0]?.passwordHash).not.toBe(newUser.password);

		const cookie = sessionCookie(res);
		expect(cookie).toBeUndefined();
		expect(res.body.message).toContain("pendiente de activación");
	});

	it("returns 409 when the email is already registered", async () => {
		await request(app).post("/api/auth/register").send(newUser);
		const res = await request(app)
			.post("/api/auth/register")
			.send({ ...newUser, email: "ana@example.com" });

		expect(res.status).toBe(409);
	});

	it("returns 400 with the invalid fields", async () => {
		const res = await request(app)
			.post("/api/auth/register")
			.send({ name: "", email: "not-an-email", password: "123" });

		expect(res.status).toBe(400);
		const fields = res.body.errors.map((error: { field: string }) => error.field);
		expect(fields).toEqual(
			expect.arrayContaining(["name", "lastname", "email", "password"]),
		);
	});
});

	describe("POST /api/auth/login", () => {
	beforeEach(async () => {
		await request(app).post("/api/auth/register").send(newUser);
		store.users[0]!.active = true;
		store.users[0]!.isActive = true;
	});

	it("logs in with valid credentials and sets the session cookie", async () => {
		const res = await request(app)
			.post("/api/auth/login")
			.send({ email: "ANA@example.com", password: newUser.password });

		expect(res.status).toBe(200);
		expect(res.body.user.email).toBe("ana@example.com");
		expect(sessionCookie(res)).toContain("HttpOnly");
	});

	it("sets a persistent cookie only when rememberMe is enabled", async () => {
		const session = await request(app)
			.post("/api/auth/login")
			.send({ email: newUser.email, password: newUser.password });
		const remembered = await request(app)
			.post("/api/auth/login")
			.send({ email: newUser.email, password: newUser.password, rememberMe: true });

		expect(sessionCookie(session)).not.toContain("Max-Age=");
		expect(sessionCookie(remembered)).toContain("Max-Age=");
	});

	it("returns the same 401 for a wrong password and an unknown email", async () => {
		const wrongPassword = await request(app)
			.post("/api/auth/login")
			.send({ email: newUser.email, password: "wrong-password" });
		const unknownEmail = await request(app)
			.post("/api/auth/login")
			.send({ email: "nobody@example.com", password: "whatever1" });

		expect(wrongPassword.status).toBe(401);
		expect(unknownEmail.status).toBe(401);
		expect(wrongPassword.body).toEqual(unknownEmail.body);
		expect(sessionCookie(wrongPassword)).toBeUndefined();
	});

	it("returns 403 for an inactive user", async () => {
		store.users[0]!.active = false;
		const res = await request(app)
			.post("/api/auth/login")
			.send({ email: newUser.email, password: newUser.password });

		expect(res.status).toBe(403);
	});
});

describe("GET /api/auth/me and POST /api/auth/logout", () => {
	it("returns 401 without a session", async () => {
		const res = await request(app).get("/api/auth/me");
		expect(res.status).toBe(401);
	});

	it("returns 401 with a tampered token", async () => {
		const res = await request(app)
			.get("/api/auth/me")
			.set("Cookie", "access_token=not-a-real-token");
		expect(res.status).toBe(401);
	});

	it("returns the current user with the session cookie and clears it on logout", async () => {
		const agent = request.agent(app);
		await agent.post("/api/auth/register").send(newUser);
		store.users[0]!.active = true;
		store.users[0]!.isActive = true;
		await agent
			.post("/api/auth/login")
			.send({ email: newUser.email, password: newUser.password });

		const me = await agent.get("/api/auth/me");
		expect(me.status).toBe(200);
		expect(me.body.user.email).toBe("ana@example.com");

		const logout = await agent.post("/api/auth/logout");
		expect(logout.status).toBe(204);
		expect(sessionCookie(logout)).toMatch(/Expires=Thu, 01 Jan 1970/);

		const afterLogout = await agent.get("/api/auth/me");
		expect(afterLogout.status).toBe(401);
	});

	it("returns 401 when the user was deactivated after logging in", async () => {
		const agent = request.agent(app);
		await agent.post("/api/auth/register").send(newUser);
		store.users[0]!.active = true;
		store.users[0]!.isActive = true;
		await agent
			.post("/api/auth/login")
			.send({ email: newUser.email, password: newUser.password });
		store.users[0]!.active = false;
		store.users[0]!.isActive = false;

		const res = await agent.get("/api/auth/me");
		expect(res.status).toBe(401);
	});
});

describe("role middleware", () => {
	const adminApp = express();
	beforeAll(async () => {
		const { default: cookieParser } = await import("cookie-parser");
		adminApp.use(cookieParser());
		adminApp.get("/admin-only", requireAuth, requireRoles(...ADMIN_ROLES), (_req, res) => {
			res.status(200).json({ ok: true });
		});
	});

	it("returns 401 without a session, 403 for a client and 200 for an admin", async () => {
		await request(app).post("/api/auth/register").send(newUser);
		store.users[0]!.active = true;
		store.users[0]!.isActive = true;
		const login = await request(app)
			.post("/api/auth/login")
			.send({ email: newUser.email, password: newUser.password });
		const cookie = sessionCookie(login)!;

		const anonymous = await request(adminApp).get("/admin-only");
		expect(anonymous.status).toBe(401);

		const asClient = await request(adminApp).get("/admin-only").set("Cookie", cookie);
		expect(asClient.status).toBe(403);

		store.users[0]!.role = USER_ROLE.ADMIN;
		const asAdmin = await request(adminApp).get("/admin-only").set("Cookie", cookie);
		expect(asAdmin.status).toBe(200);
	});
});

describe("rate limit", () => {
	it("answers 429 after too many attempts", async () => {
		const limitedApp = express();
		limitedApp.post("/login", createAuthRateLimiter(2), (_req, res) => {
			res.status(401).end();
		});

		await request(limitedApp).post("/login");
		await request(limitedApp).post("/login");
		const blocked = await request(limitedApp).post("/login");

		expect(blocked.status).toBe(429);
	});
});

describe("CSRF / CORS", () => {
	it("rejects state-changing requests from origins that are not allowed", async () => {
		const res = await request(app)
			.post("/api/auth/login")
			.set("Origin", "https://evil.example.com")
			.send({ email: newUser.email, password: newUser.password });

		expect(res.status).not.toBe(200);
		expect(sessionCookie(res)).toBeUndefined();
	});

	it("allows credentials for the frontend origin", async () => {
		const res = await request(app)
			.options("/api/auth/login")
			.set("Origin", "http://localhost:5173")
			.set("Access-Control-Request-Method", "POST");

		expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
		expect(res.headers["access-control-allow-credentials"]).toBe("true");
	});
});

describe("seedMasterAdmin", () => {
	it("creates the Master Admin once and never overwrites it", async () => {
		await seedMasterAdmin();
		expect(store.users).toHaveLength(1);
		expect(store.users[0]).toMatchObject({
			firstName: "Master",
			lastName: "Admin",
			email: "master@dobleeje.com",
			role: USER_ROLE.MASTER_ADMIN,
			isActive: true,
		});
		const originalHash = store.users[0]!.passwordHash;

		process.env.MASTER_ADMIN_PASSWORD = "another-password";
		await seedMasterAdmin();
		expect(store.users).toHaveLength(1);
		expect(store.users[0]!.passwordHash).toBe(originalHash);

		const login = await request(app)
			.post("/api/auth/login")
			.send({ email: "master@dobleeje.com", password: "master-password" });
		expect(login.status).toBe(200);
		expect(login.body.user.role).toBe(USER_ROLE.MASTER_ADMIN);
	});
});
