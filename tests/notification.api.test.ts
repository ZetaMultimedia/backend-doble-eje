import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
	users: new Map<string, { _id: string; email: string; role: string; isActive: boolean }>(),
	notifications: [] as object[],
}));

const notificationService = vi.hoisted(() => ({
	listMine: vi.fn(),
	markRead: vi.fn(),
	markAllRead: vi.fn(),
}));

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findById: async (id: string) => store.users.get(id) ?? null,
	},
}));

vi.mock("../src/services/notification.service.js", () => ({
	notificationServices: notificationService,
}));

process.env.JWT_SECRET = "test-secret";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { USER_ROLE } = await import("../src/models/user.model.js");
const { signAccessToken } = await import("../src/utils/token.js");

function authCookie() {
	const id = "aaaaaaaaaaaaaaaaaaaaaaaa";
	store.users.set(id, {
		_id: id,
		email: "client@test.com",
		role: USER_ROLE.CLIENT,
		isActive: true,
	});
	return `access_token=${signAccessToken({ id, role: USER_ROLE.CLIENT }).token}`;
}

beforeEach(() => {
	store.users.clear();
	store.notifications.length = 0;
	vi.clearAllMocks();
});

describe("/api/notifications", () => {
	it("requires authentication", async () => {
		expect((await request(app).get("/api/notifications")).status).toBe(401);
	});

	it("lists only the authenticated user's notifications with pagination", async () => {
		notificationService.listMine.mockResolvedValue({
			items: [{ id: "n1" }],
			total: 1,
			unread: 1,
		});

		const res = await request(app)
			.get("/api/notifications?page=2&limit=10")
			.set("Cookie", authCookie());

		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({
			items: [{ id: "n1" }],
			total: 1,
			unread: 1,
			page: 2,
			limit: 10,
			totalPages: 1,
		});
		expect(notificationService.listMine).toHaveBeenCalledWith(
			"aaaaaaaaaaaaaaaaaaaaaaaa",
			2,
			10,
		);
	});

	it("rejects invalid pagination and notification ids", async () => {
		const cookie = authCookie();
		expect(
			(await request(app).get("/api/notifications?limit=100").set("Cookie", cookie)).status,
		).toBe(400);
		expect(
			(await request(app).patch("/api/notifications/not-an-id/read").set("Cookie", cookie)).status,
		).toBe(400);
	});

	it("marks one notification read and scopes the operation to the session user", async () => {
		notificationService.markRead.mockResolvedValue({ _id: "n1", readAt: new Date() });

		const res = await request(app)
			.patch("/api/notifications/507f1f77bcf86cd799439011/read")
			.set("Cookie", authCookie());

		expect(res.status).toBe(200);
		expect(notificationService.markRead).toHaveBeenCalledWith(
			"aaaaaaaaaaaaaaaaaaaaaaaa",
			"507f1f77bcf86cd799439011",
		);
	});

	it("marks all own notifications read", async () => {
		notificationService.markAllRead.mockResolvedValue({ modifiedCount: 3 });

		const res = await request(app)
			.patch("/api/notifications/read-all")
			.set("Cookie", authCookie());

		expect(res.status).toBe(200);
		expect(res.body).toEqual({ modified: 3 });
		expect(notificationService.markAllRead).toHaveBeenCalledWith("aaaaaaaaaaaaaaaaaaaaaaaa");
	});
});
