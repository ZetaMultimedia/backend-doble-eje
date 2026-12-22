import { beforeEach, describe, expect, it, vi } from "vitest";

type StoredNotification = {
	_id: string;
	userId: string;
	createdAt: Date;
	scheduledAt?: Date;
	readAt?: Date;
};

const store = vi.hoisted(() => ({ notifications: [] as StoredNotification[] }));

function matches(notification: StoredNotification, filter: Record<string, unknown>) {
	return Object.entries(filter).every(([key, value]) => {
		if (key === "$or" && Array.isArray(value)) {
			return value.some((branch) => matches(notification, branch as Record<string, unknown>));
		}
		if (key === "scheduledAt" && value && typeof value === "object") {
			if ("$exists" in value) return (value as { $exists: boolean }).$exists === (notification.scheduledAt !== undefined);
			if ("$lte" in value) return !notification.scheduledAt || notification.scheduledAt <= (value as { $lte: Date }).$lte;
		}
		if (key === "readAt" && value && typeof value === "object" && "$exists" in value) {
			return (value as { $exists: boolean }).$exists === (notification.readAt !== undefined);
		}
		return notification[key as keyof StoredNotification] === value;
	});
}

const model = vi.hoisted(() => ({
	find: vi.fn((filter: Record<string, unknown>) => {
		const query = {
			sort: () => query,
			skip: (amount: number) => {
				query.items = query.items.slice(amount);
				return query;
			},
			limit: (amount: number) => {
				query.items = query.items.slice(0, amount);
				return query;
			},
			items: store.notifications.filter((notification) => matches(notification, filter)),
			then: (resolve: (value: StoredNotification[]) => unknown) => Promise.resolve(resolve(query.items)),
		};
		return query;
	}),
	countDocuments: vi.fn(async (filter: Record<string, unknown>) =>
		store.notifications.filter((notification) => matches(notification, filter)).length,
	),
	findOneAndUpdate: vi.fn(async (filter: Record<string, unknown>, update: { $set: { readAt: Date } }) => {
		const notification = store.notifications.find((entry) => matches(entry, filter));
		if (notification) notification.readAt = update.$set.readAt;
		return notification ?? null;
	}),
	updateMany: vi.fn(async (filter: Record<string, unknown>, update: { $set: { readAt: Date } }) => {
		let modifiedCount = 0;
		for (const notification of store.notifications) {
			if (matches(notification, filter)) {
				notification.readAt = update.$set.readAt;
				modifiedCount += 1;
			}
		}
		return { modifiedCount };
	}),
}));

vi.mock("../src/models/notification.model.js", () => ({ NotificationModel: model }));

const { notificationServices } = await import("../src/services/notification.service.js");

beforeEach(() => {
	store.notifications = [
		{ _id: "a1", userId: "user-a", createdAt: new Date("2026-01-03") },
		{ _id: "a2", userId: "user-a", createdAt: new Date("2026-01-02") },
		{ _id: "b1", userId: "user-b", createdAt: new Date("2026-01-01") },
		{ _id: "future", userId: "user-a", createdAt: new Date("2026-01-04"), scheduledAt: new Date("2027-01-05") },
	];
	vi.clearAllMocks();
});

describe("notification service ownership", () => {
	it("lists only one user's notifications and unread count", async () => {
		const result = await notificationServices.listMine("user-a", 1, 20);

		expect(result.items.map((item) => item._id)).toEqual(["a1", "a2"]);
		expect(result.total).toBe(2);
		expect(result.unread).toBe(2);
		expect(model.find).toHaveBeenCalledWith({
			userId: "user-a",
			$or: [{ scheduledAt: { $exists: false } }, { scheduledAt: { $lte: expect.any(Date) } }],
		});
	});

	it("cannot mark another user's notification as read", async () => {
		const result = await notificationServices.markRead("user-a", "b1");

		expect(result).toBeNull();
		expect(store.notifications.find((item) => item._id === "b1")?.readAt).toBeUndefined();
	});

	it("marks all notifications only for the requested user", async () => {
		const result = await notificationServices.markAllRead("user-a");

		expect(result.modifiedCount).toBe(3);
		expect(store.notifications.filter((item) => item.userId === "user-a").every((item) => item.readAt)).toBe(true);
		expect(store.notifications.find((item) => item.userId === "user-b")?.readAt).toBeUndefined();
	});
});
