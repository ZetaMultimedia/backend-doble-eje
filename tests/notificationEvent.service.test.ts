import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { NOTIFICATION_CHANNEL, NOTIFICATION_EVENT } from "../src/models/notification.model.js";

const mocks = vi.hoisted(() => ({
	findById: vi.fn(),
	create: vi.fn(),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: { findById: mocks.findById },
}));

vi.mock("../src/services/notification.service.js", () => ({
	notificationServices: { create: mocks.create },
}));

const { notificationEventService } = await import("../src/services/notificationEvent.service.js");

const preferences = {
	channels: { inApp: true, email: true, push: false, whatsapp: false },
	events: Object.fromEntries(Object.values(NOTIFICATION_EVENT).map((event) => [event, true])),
	timezone: "UTC",
};

beforeEach(() => {
	vi.clearAllMocks();
	mocks.findById.mockResolvedValue({ notificationPreferences: preferences });
	mocks.create.mockResolvedValue({ _id: "notification-1" });
});

describe("notification event service", () => {
	it("creates a queued notification through the configured channels", async () => {
		await notificationEventService.emit({
			userId: "507f1f77bcf86cd799439011",
			event: NOTIFICATION_EVENT.VISIT_CONFIRMED,
			data: { inquiryId: "inquiry-1" },
			dedupeKey: "visit:inquiry-1",
		});

		expect(mocks.create).toHaveBeenCalledWith(
			expect.objectContaining({
				userId: new Types.ObjectId("507f1f77bcf86cd799439011"),
				event: NOTIFICATION_EVENT.VISIT_CONFIRMED,
				title: "Visita confirmada",
				channels: [NOTIFICATION_CHANNEL.IN_APP, NOTIFICATION_CHANNEL.EMAIL],
				dedupeKey: "visit:inquiry-1",
				data: { inquiryId: "inquiry-1" },
			}),
		);
	});

	it("skips disabled events and users without enabled channels", async () => {
		mocks.findById.mockResolvedValueOnce({
			notificationPreferences: {
				...preferences,
				events: { ...preferences.events, [NOTIFICATION_EVENT.PAYMENT_PENDING]: false },
			},
		});
		expect(
			await notificationEventService.emit({
				userId: "507f1f77bcf86cd799439011",
				event: NOTIFICATION_EVENT.PAYMENT_PENDING,
			}),
		).toBeNull();

		mocks.findById.mockResolvedValueOnce({
			notificationPreferences: {
				...preferences,
				channels: { inApp: false, email: false, push: false, whatsapp: false },
			},
		});
		expect(
			await notificationEventService.emit({
				userId: new Types.ObjectId("507f1f77bcf86cd799439011"),
				event: NOTIFICATION_EVENT.VISIT_CONFIRMED,
			}),
		).toBeNull();
		expect(mocks.create).not.toHaveBeenCalled();
	});

	it("reports a missing user", async () => {
		mocks.findById.mockResolvedValue(null);
		await expect(
			notificationEventService.emit({
				userId: "507f1f77bcf86cd799439012",
				event: NOTIFICATION_EVENT.ORDER_UNSCHEDULED,
			}),
		).rejects.toThrow("USER-NOT-FOUND");
	});
});
