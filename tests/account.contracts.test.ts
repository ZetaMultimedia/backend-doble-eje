import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ids = {
	admin: "507f1f77bcf86cd799439011",
	target: "507f1f77bcf86cd799439012",
};

const mocks = vi.hoisted(() => ({
	connectDB: vi.fn(),
	jwtVerify: vi.fn(),
	findById: vi.fn(),
	findByIdWithPasswordHash: vi.fn(),
	findByEmail: vi.fn(),
	updateById: vi.fn(),
	requestDeletion: vi.fn(),
	permanentlyDelete: vi.fn(),
	locationFind: vi.fn(),
	locationUpsert: vi.fn(),
	orderCount: vi.fn(),
	locationCount: vi.fn(),
	inquiryCount: vi.fn(),
	notificationCount: vi.fn(),
	couponCount: vi.fn(),
	productCount: vi.fn(),
	userAuditCount: vi.fn(),
	categoryAuditCount: vi.fn(),
	zoneAuditCount: vi.fn(),
	bcryptCompare: vi.fn(),
	bcryptHash: vi.fn(),
}));

vi.mock("../src/config/connectDb.js", () => ({ connectDB: mocks.connectDB }));
vi.mock("jsonwebtoken", () => ({
	default: { verify: mocks.jwtVerify, sign: vi.fn() },
}));
vi.mock("bcryptjs", () => ({
	default: { compare: mocks.bcryptCompare, hash: mocks.bcryptHash },
}));
vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findById: mocks.findById,
		findByIdWithPasswordHash: mocks.findByIdWithPasswordHash,
		findByEmail: mocks.findByEmail,
		updateById: mocks.updateById,
		requestDeletion: mocks.requestDeletion,
		permanentlyDelete: mocks.permanentlyDelete,
	},
}));
vi.mock("../src/services/deliveryLocation.service.js", () => ({
	deliveryLocationService: {
		findForUser: mocks.locationFind,
		upsertForUser: mocks.locationUpsert,
	},
}));
vi.mock("../src/models/order.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/order.model.js")>(
		"../src/models/order.model.js",
	);
	return { ...actual, OrderModel: { countDocuments: mocks.orderCount } };
});
vi.mock("../src/models/destination.models.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/destination.models.js")>(
		"../src/models/destination.models.js",
	);
	return {
		...actual,
		DeliveryLocationModel: { countDocuments: mocks.locationCount },
	};
});
vi.mock("../src/models/inquiry.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/inquiry.model.js")>(
		"../src/models/inquiry.model.js",
	);
	return { ...actual, InquiryModel: { countDocuments: mocks.inquiryCount } };
});
vi.mock("../src/models/notification.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/notification.model.js")>(
		"../src/models/notification.model.js",
	);
	return { ...actual, NotificationModel: { countDocuments: mocks.notificationCount } };
});
vi.mock("../src/models/coupon.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/coupon.model.js")>(
		"../src/models/coupon.model.js",
	);
	return { ...actual, CouponModel: { countDocuments: mocks.couponCount } };
});
vi.mock("../src/models/product.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/product.model.js")>(
		"../src/models/product.model.js",
	);
	return { ...actual, ProductModel: { countDocuments: mocks.productCount } };
});
vi.mock("../src/models/category.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/category.model.js")>(
		"../src/models/category.model.js",
	);
	return { ...actual, CategoryModel: { countDocuments: mocks.categoryAuditCount } };
});
vi.mock("../src/models/zone.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/zone.model.js")>(
		"../src/models/zone.model.js",
	);
	return { ...actual, ZoneModel: { countDocuments: mocks.zoneAuditCount } };
});
vi.mock("../src/models/user.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/user.model.js")>(
		"../src/models/user.model.js",
	);
	return { ...actual, UserModel: { countDocuments: mocks.userAuditCount } };
});

import app from "../src/app.js";
import { USER_ROLE } from "../src/models/user.model.js";

const admin = {
	_id: ids.admin,
	firstName: "Admin",
	lastName: "Root",
	email: "admin@example.com",
	role: USER_ROLE.ADMIN,
	isActive: true,
	pendingDeletion: false,
};

beforeEach(() => {
	vi.clearAllMocks();
	process.env.JWT_KEY = "test-secret";
	mocks.connectDB.mockResolvedValue(undefined);
	mocks.jwtVerify.mockReturnValue({ id: ids.admin });
	mocks.findById.mockResolvedValue(admin);
	mocks.findByEmail.mockResolvedValue(null);
	mocks.updateById.mockResolvedValue({ ...admin, email: "new@example.com" });
	mocks.requestDeletion.mockResolvedValue({
		...admin,
		pendingDeletion: true,
		pendingDeletionRequestedAt: new Date("2026-12-23T12:00:00.000Z"),
	});
	mocks.findByIdWithPasswordHash.mockResolvedValue({ ...admin, passwordHash: "hash" });
	mocks.bcryptCompare.mockResolvedValue(true);
	mocks.bcryptHash.mockResolvedValue("new-hash");
	mocks.orderCount.mockResolvedValue(0);
	mocks.locationCount.mockResolvedValue(0);
	mocks.inquiryCount.mockResolvedValue(0);
	mocks.notificationCount.mockResolvedValue(0);
	mocks.couponCount.mockResolvedValue(0);
	mocks.productCount.mockResolvedValue(0);
	mocks.userAuditCount.mockResolvedValue(0);
	mocks.categoryAuditCount.mockResolvedValue(0);
	mocks.zoneAuditCount.mockResolvedValue(0);
	mocks.permanentlyDelete.mockResolvedValue({ deletedCount: 1 });
	mocks.locationFind.mockResolvedValue(null);
	mocks.locationUpsert.mockResolvedValue({
		user: ids.admin,
		address: "Calle 1",
		reference: "Portón",
		location: { type: "Point", coordinates: [-58.4, -34.6] },
	});
});

describe("authenticated account contracts", () => {
	it("updates only the current profile and never returns passwordHash", async () => {
		const response = await request(app)
			.patch("/api/auth/me")
			.set("Authorization", "Bearer valid-token")
			.send({ firstName: "Nuevo", email: "new@example.com", password: "new-password" });

		expect(response.status).toBe(200);
		expect(response.body.user).not.toHaveProperty("passwordHash");
		expect(mocks.updateById).toHaveBeenCalledWith(
			ids.admin,
			expect.objectContaining({ firstName: "Nuevo", email: "new@example.com", passwordHash: "new-hash" }),
		);
	});

	it("rejects out-of-range location coordinates and does not write", async () => {
		const response = await request(app)
			.put("/api/auth/delivery-location")
			.set("Authorization", "Bearer valid-token")
			.send({ address: "Calle 1", longitude: 181, latitude: -34.6 });

		expect(response.status).toBe(400);
		expect(mocks.locationUpsert).not.toHaveBeenCalled();
	});

	it("upserts a location scoped to the authenticated user", async () => {
		const response = await request(app)
			.put("/api/auth/delivery-location")
			.set("Authorization", "Bearer valid-token")
			.send({ address: "Calle 1", reference: "Portón", longitude: -58.4, latitude: -34.6 });

		expect(response.status).toBe(200);
		expect(mocks.locationUpsert).toHaveBeenCalledWith(ids.admin, {
			address: "Calle 1",
			reference: "Portón",
			longitude: -58.4,
			latitude: -34.6,
		});
	});

	it("records an account-deletion request without deleting the account", async () => {
		const response = await request(app)
			.post("/api/auth/deletion-request")
			.set("Authorization", "Bearer valid-token")
			.send({});

		expect(response.status).toBe(202);
		expect(response.body.deletion.requested).toBe(true);
		expect(mocks.requestDeletion).toHaveBeenCalledWith(ids.admin);
		expect(mocks.permanentlyDelete).not.toHaveBeenCalled();
	});
});

describe("admin permanent user deletion safeguards", () => {
	it("requires the requester password", async () => {
		mocks.bcryptCompare.mockResolvedValue(false);
		const response = await request(app)
			.delete(`/api/users/${ids.target}/permanent`)
			.set("Authorization", "Bearer valid-token")
			.send({ password: "wrong" });

		expect(response.status).toBe(401);
		expect(mocks.permanentlyDelete).not.toHaveBeenCalled();
	});

	it("blocks deletion when orders or locations would be orphaned", async () => {
		mocks.orderCount.mockResolvedValue(1);
		const response = await request(app)
			.delete(`/api/users/${ids.target}/permanent`)
			.set("Authorization", "Bearer valid-token")
			.send({ password: "correct" });

		expect(response.status).toBe(409);
		expect(mocks.permanentlyDelete).not.toHaveBeenCalled();
	});

	it("deletes a referenced-free non-master user after password verification", async () => {
		mocks.findById.mockImplementation(async (id: string) =>
			id === ids.admin ? admin : { ...admin, _id: ids.target, role: USER_ROLE.CLIENT },
		);
		const response = await request(app)
			.delete(`/api/users/${ids.target}/permanent`)
			.set("Authorization", "Bearer valid-token")
			.send({ password: "correct" });

		expect(response.status).toBe(204);
		expect(mocks.permanentlyDelete).toHaveBeenCalledWith(ids.target);
	});

	it.each([
		["self", ids.admin, USER_ROLE.ADMIN],
		["master admin", ids.target, USER_ROLE.MASTER_ADMIN],
	])("blocks %s deletion", async (_label, targetId, role) => {
		mocks.findById.mockImplementation(async (id: string) =>
			id === ids.admin ? admin : { ...admin, _id: targetId, role },
		);
		const response = await request(app)
			.delete(`/api/users/${targetId}/permanent`)
			.set("Authorization", "Bearer valid-token")
			.send({ password: "correct" });

		expect(response.status).toBe(400);
		expect(mocks.permanentlyDelete).not.toHaveBeenCalled();
	});

	it.each([
		["inquiry", "inquiryCount"],
		["notification", "notificationCount"],
		["coupon", "couponCount"],
		["product", "productCount"],
		["audit", "categoryAuditCount"],
	])("blocks deletion with a %s reference", async (_label, counter) => {
		(mocks[counter as keyof typeof mocks] as ReturnType<typeof vi.fn>).mockResolvedValue(1);
		const response = await request(app)
			.delete(`/api/users/${ids.target}/permanent`)
			.set("Authorization", "Bearer valid-token")
			.send({ password: "correct" });

		expect(response.status).toBe(409);
		expect(mocks.permanentlyDelete).not.toHaveBeenCalled();
	});

	it("checks coupon deletion-audit references before deleting", async () => {
		mocks.couponCount.mockResolvedValue(0);
		await request(app)
			.delete(`/api/users/${ids.target}/permanent`)
			.set("Authorization", "Bearer valid-token")
			.send({ password: "correct" });

		expect(mocks.couponCount).toHaveBeenCalledWith({
			$or: [{ userId: ids.target }, { pendingDeletionRequestedBy: ids.target }],
		});
	});
});
