import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	orderFind: vi.fn(),
	couponFind: vi.fn(),
	exists: vi.fn(),
	emit: vi.fn(),
}));

vi.mock("../src/models/order.model.js", () => ({
	ORDER_STATUS: { SCHEDULED: "SCHEDULED", PENDING: "PENDING", PREPARING: "PREPARING" },
	OrderModel: { find: mocks.orderFind },
}));
vi.mock("../src/models/coupon.model.js", () => ({
	CouponModel: { find: mocks.couponFind },
}));
vi.mock("../src/models/notification.model.js", () => ({
	NOTIFICATION_EVENT: {
		SHIPPING_SAME_DAY: "SHIPPING_SAME_DAY",
		ORDER_UNSCHEDULED: "ORDER_UNSCHEDULED",
		COUPON_EXPIRING: "COUPON_EXPIRING",
	},
	NotificationModel: { exists: mocks.exists },
}));
vi.mock("../src/services/notificationEvent.service.js", () => ({
	notificationEventService: { emit: mocks.emit },
}));

const { notificationReminderService } = await import("../src/services/notificationReminder.service.js");

beforeEach(() => {
	vi.clearAllMocks();
	mocks.orderFind.mockImplementation((filter: Record<string, unknown>) =>
		(filter.status === "SCHEDULED" ? [{
			_id: "order-scheduled",
			user_id: "user-1",
			scheduled_delivery_date: new Date("2026-12-22T14:00:00.000Z"),
		}] : [{
			_id: "order-unscheduled",
			user_id: "user-2",
		}]),
	);
	mocks.couponFind.mockResolvedValue([{
		_id: "coupon-1",
		userId: "user-3",
		name: "SOON",
		expiration: new Date("2026-12-22T20:00:00.000Z"),
	}]);
	mocks.exists.mockResolvedValue(false);
	mocks.emit.mockResolvedValue({ _id: "notification-1" });
});

describe("notification reminder service", () => {
	it("generates same-day, unscheduled-order, and expiring-coupon reminders", async () => {
		const count = await notificationReminderService.generate(new Date("2026-12-22T10:00:00.000Z"));

		expect(count).toBe(3);
		expect(mocks.emit).toHaveBeenCalledTimes(3);
		expect(mocks.emit).toHaveBeenCalledWith(expect.objectContaining({
			event: "SHIPPING_SAME_DAY",
			dedupeKey: "order:order-scheduled:shipping-same-day:2026-12-22",
		}));
		expect(mocks.emit).toHaveBeenCalledWith(expect.objectContaining({
			event: "ORDER_UNSCHEDULED",
			dedupeKey: "order:order-unscheduled:unscheduled",
		}));
		expect(mocks.emit).toHaveBeenCalledWith(expect.objectContaining({
			event: "COUPON_EXPIRING",
			dedupeKey: "coupon:coupon-1:expiring:2026-12-22",
		}));
	});

	it("does not duplicate existing reminders", async () => {
		mocks.exists.mockResolvedValue(true);

		expect(await notificationReminderService.generate(new Date("2026-12-22T10:00:00.000Z"))).toBe(0);
		expect(mocks.emit).not.toHaveBeenCalled();
	});
});
