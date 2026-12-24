import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Categories, orders and users must accept the browser session (HttpOnly
// cookie), not only a Bearer header. The data layer is mocked: these tests
// only check authentication and roles on each router.
interface StoredUser {
	_id: string;
	email: string;
	role: string;
	isActive: boolean;
	notificationPreferences: {
		channels: { inApp: boolean; email: boolean; push: boolean; whatsapp: boolean };
		events: Record<string, boolean>;
		timezone: string;
	};
	availabilityWeekdays: number[];
}

const store = vi.hoisted(() => ({ users: [] as StoredUser[], nextId: 1 }));

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findById: async (id: string) => store.users.find((user) => user._id === id) ?? null,
		findByEmail: async () => null,
		create: async () => null,
		list: async () => ({ users: [], total: 0 }),
		updateById: async (
			id: string,
			data: {
				notificationPreferences?: StoredUser["notificationPreferences"];
				availabilityWeekdays?: number[];
			},
		) => {
			const user = store.users.find((entry) => entry._id === id);
			if (!user) return null;
			if (data.notificationPreferences) user.notificationPreferences = data.notificationPreferences;
			if (data.availabilityWeekdays) user.availabilityWeekdays = data.availabilityWeekdays;
			return user;
		},
	},
}));

vi.mock("../src/useCases/category.useCases.js", () => ({
	categoryUseCases: {
		list: vi.fn(async (includeInactive: boolean) => [{ name: "Eléctricas", includeInactive }]),
		create: vi.fn(async (data: { name: string }) => ({ _id: "c1", ...data, isActive: true })),
	},
}));

vi.mock("../src/useCases/order.useCases.js", () => ({
	orderUseCases: {
		listMine: vi.fn(async (userId: string) => [{ _id: "o1", user_id: userId }]),
		list: vi.fn(async () => [{ _id: "o1" }, { _id: "o2" }]),
	},
}));

process.env.JWT_SECRET = "test-secret";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { USER_ROLE } = await import("../src/models/user.model.js");
const { signAccessToken } = await import("../src/utils/token.js");

function cookieFor(role: (typeof USER_ROLE)[keyof typeof USER_ROLE]) {
	const id = String(store.nextId++).padStart(24, "a");
	store.users.push({
		_id: id,
		email: `${role}@test.com`,
		role,
		isActive: true,
		notificationPreferences: {
			channels: { inApp: true, email: true, push: false, whatsapp: false },
			events: { VISIT_CONFIRMED: true },
			timezone: "UTC",
		},
		availabilityWeekdays: [],
	});
	return `access_token=${signAccessToken({ id, role }).token}`;
}

beforeEach(() => {
	store.users.length = 0;
	store.nextId = 1;
});

describe("/api/categories with the cookie session", () => {
	it("lets Admin and Master Admin create, rejects clients and anonymous users", async () => {
		const body = { name: "Manuales" };

		expect((await request(app).post("/api/categories").send(body)).status).toBe(401);
		expect(
			(await request(app).post("/api/categories").set("Cookie", cookieFor(USER_ROLE.CLIENT)).send(body))
				.status,
		).toBe(403);
		expect(
			(await request(app).post("/api/categories").set("Cookie", cookieFor(USER_ROLE.ADMIN)).send(body))
				.status,
		).toBe(201);
		expect(
			(
				await request(app)
					.post("/api/categories")
					.set("Cookie", cookieFor(USER_ROLE.MASTER_ADMIN))
					.send(body)
			).status,
		).toBe(201);
	});

	it("is public to read, and shows inactive ones only to admins", async () => {
		const anonymous = await request(app).get("/api/categories?includeInactive=true");
		expect(anonymous.status).toBe(200);
		expect(anonymous.body.data[0].includeInactive).toBe(false);

		const asMaster = await request(app)
			.get("/api/categories?includeInactive=true")
			.set("Cookie", cookieFor(USER_ROLE.MASTER_ADMIN));
		expect(asMaster.body.data[0].includeInactive).toBe(true);
	});

	it("reads as a visitor with an expired or invalid cookie instead of failing", async () => {
		const res = await request(app)
			.get("/api/categories?includeInactive=true")
			.set("Cookie", "access_token=not-a-valid-token");
		expect(res.status).toBe(200);
		expect(res.body.data[0].includeInactive).toBe(false);
	});

	it("still rejects writes with an invalid cookie", async () => {
		const res = await request(app)
			.post("/api/categories")
			.set("Cookie", "access_token=not-a-valid-token")
			.send({ name: "Manuales" });
		expect(res.status).toBe(401);
	});
});

describe("/api/orders with the cookie session", () => {
	it("lists my orders with the cookie and all orders for Admin and Master Admin", async () => {
		expect((await request(app).get("/api/orders/me")).status).toBe(401);
		expect((await request(app).get("/api/orders/me").set("Cookie", cookieFor(USER_ROLE.CLIENT))).status).toBe(
			200,
		);
		expect((await request(app).get("/api/orders").set("Cookie", cookieFor(USER_ROLE.CLIENT))).status).toBe(403);
		expect((await request(app).get("/api/orders").set("Cookie", cookieFor(USER_ROLE.ADMIN))).status).toBe(200);
		expect(
			(await request(app).get("/api/orders").set("Cookie", cookieFor(USER_ROLE.MASTER_ADMIN))).status,
		).toBe(200);
	});
});

describe("/api/users with the cookie session", () => {
	it("is available to Admin and Master Admin", async () => {
		expect((await request(app).get("/api/users")).status).toBe(401);
		expect((await request(app).get("/api/users").set("Cookie", cookieFor(USER_ROLE.ADMIN))).status).toBe(
			200,
		);
		expect(
			(await request(app).get("/api/users").set("Cookie", cookieFor(USER_ROLE.MASTER_ADMIN))).status,
		).toBe(200);
	});
});

describe("/api/auth/notification-preferences", () => {
	it("requires authentication and returns the current user's preferences", async () => {
		expect((await request(app).get("/api/auth/notification-preferences")).status).toBe(401);

		const res = await request(app)
			.get("/api/auth/notification-preferences")
			.set("Cookie", cookieFor(USER_ROLE.CLIENT));

		expect(res.status).toBe(200);
		expect(res.body.preferences).toMatchObject({
			channels: { inApp: true, email: true, push: false, whatsapp: false },
			timezone: "UTC",
		});
	});

	it("updates only allowed preference values", async () => {
		const cookie = cookieFor(USER_ROLE.CLIENT);
		const updated = await request(app)
			.patch("/api/auth/notification-preferences")
			.set("Cookie", cookie)
			.send({
				channels: { email: false },
				events: { VISIT_CONFIRMED: false },
				timezone: "America/Argentina/Tucuman",
			});

		expect(updated.status).toBe(200);
		expect(updated.body.preferences).toMatchObject({
			channels: { inApp: true, email: false },
			events: { VISIT_CONFIRMED: false },
			timezone: "America/Argentina/Tucuman",
		});
	});

	it("rejects unknown keys and empty updates", async () => {
		const cookie = cookieFor(USER_ROLE.CLIENT);
		expect(
			(
				await request(app)
					.patch("/api/auth/notification-preferences")
					.set("Cookie", cookie)
					.send({ channels: { sms: true } })
			).status,
		).toBe(400);
		expect(
			(
				await request(app)
					.patch("/api/auth/notification-preferences")
					.set("Cookie", cookie)
					.send({})
			).status,
		).toBe(400);
		expect(
			(
				await request(app)
					.patch("/api/auth/notification-preferences")
					.set("Cookie", cookie)
					.send({ timezone: "Mars/Colony" })
			).status,
		).toBe(400);
		expect(
			(
				await request(app)
					.patch("/api/auth/notification-preferences")
					.set("Cookie", cookie)
					.send({ timezone: "UTC", password: "should-not-pass" })
			).status,
		).toBe(400);
	});
});

describe("/api/auth/availability-preferences", () => {
	it("requires authentication and returns an empty default", async () => {
		expect((await request(app).get("/api/auth/availability-preferences")).status).toBe(401);

		const res = await request(app)
			.get("/api/auth/availability-preferences")
			.set("Cookie", cookieFor(USER_ROLE.CLIENT));

		expect(res.status).toBe(200);
		expect(res.body).toEqual({ weekdays: [] });
	});

	it("updates reusable Monday-to-Saturday preferences", async () => {
		const cookie = cookieFor(USER_ROLE.CLIENT);
		const updated = await request(app)
			.patch("/api/auth/availability-preferences")
			.set("Cookie", cookie)
			.send({ weekdays: [1, 3, 6] });

		expect(updated.status).toBe(200);
		expect(updated.body).toEqual({ weekdays: [1, 3, 6] });
		expect(
			(await request(app).get("/api/auth/availability-preferences").set("Cookie", cookie)).body,
		).toEqual({ weekdays: [1, 3, 6] });
	});

	it("rejects Sunday and duplicate preferences", async () => {
		const cookie = cookieFor(USER_ROLE.CLIENT);
		expect(
			(await request(app).patch("/api/auth/availability-preferences").set("Cookie", cookie).send({ weekdays: [0] }))
				.status,
		).toBe(400);
		expect(
			(await request(app).patch("/api/auth/availability-preferences").set("Cookie", cookie).send({ weekdays: [2, 2] }))
				.status,
		).toBe(400);
	});
});
