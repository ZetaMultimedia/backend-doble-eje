import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
	users: [] as { _id: string; email: string; role: string; isActive: boolean }[],
}));

const featureAccessServices = vi.hoisted(() => ({
	listDefinitions: vi.fn(),
	update: vi.fn(),
}));

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findById: async (id: string) => store.users.find((user) => user._id === id) ?? null,
	},
}));

vi.mock("../src/services/featureAccess.service.js", () => ({
	featureAccessServices,
}));

process.env.JWT_SECRET = "test-secret";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { USER_ROLE } = await import("../src/models/user.model.js");
const { signAccessToken } = await import("../src/utils/token.js");

function cookieFor(role: (typeof USER_ROLE)[keyof typeof USER_ROLE]) {
	const id = String(store.users.length + 1).padStart(24, "a");
	store.users.push({ _id: id, email: `${role}@test.com`, role, isActive: true });
	return `access_token=${signAccessToken({ id, role }).token}`;
}

beforeEach(() => {
	store.users.length = 0;
	vi.clearAllMocks();
	featureAccessServices.listDefinitions.mockResolvedValue([
		{ featureKey: "DELIVERY_PANEL", availability: "ACTIVE", permissions: {} },
	]);
	featureAccessServices.update.mockResolvedValue({
		featureKey: "DELIVERY_PANEL",
		availability: "ACTIVE",
		permissions: { DRIVER: ["read_assigned"] },
	});
});

describe("/api/features", () => {
	it("allows only admins to list feature definitions", async () => {
		expect((await request(app).get("/api/features")).status).toBe(401);
		expect(
			(await request(app).get("/api/features").set("Cookie", cookieFor(USER_ROLE.CLIENT))).status,
		).toBe(403);

		const res = await request(app)
			.get("/api/features")
			.set("Cookie", cookieFor(USER_ROLE.ADMIN));

		expect(res.status).toBe(200);
		expect(res.body.features).toHaveLength(1);
	});

	it("allows admins to update a feature-role pairing", async () => {
		const res = await request(app)
			.patch("/api/features/DELIVERY_PANEL")
			.set("Cookie", cookieFor(USER_ROLE.MASTER_ADMIN))
			.send({
				availability: "ACTIVE",
				permissions: { DRIVER: ["read_assigned"] },
			});

		expect(res.status).toBe(200);
		expect(featureAccessServices.update).toHaveBeenCalledWith("DELIVERY_PANEL", {
			availability: "ACTIVE",
			permissions: { DRIVER: ["read_assigned"] },
		});
	});

	it("rejects invalid feature payloads before persistence", async () => {
		const res = await request(app)
			.patch("/api/features/DELIVERY_PANEL")
			.set("Cookie", cookieFor(USER_ROLE.ADMIN))
			.send({
				availability: "ACTIVE",
				permissions: { DRIVER: ["delete_everything"] },
			});

		expect(res.status).toBe(400);
		expect(featureAccessServices.update).not.toHaveBeenCalled();
	});
});
