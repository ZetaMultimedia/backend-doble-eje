import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOTIFICATION_STATE } from "../src/models/notification.model.js";

const mocks = vi.hoisted(() => ({
	findOneAndUpdate: vi.fn(),
}));

vi.mock("../src/models/notification.model.js", () => ({
	NOTIFICATION_STATE: { QUEUED: "QUEUED", SENT: "SENT" },
	NotificationModel: { findOneAndUpdate: mocks.findOneAndUpdate },
}));

const { notificationDispatcher } = await import("../src/services/notificationDispatcher.service.js");

beforeEach(() => vi.clearAllMocks());

describe("notification dispatcher", () => {
	it("claims due queued notifications atomically until the batch is empty", async () => {
		mocks.findOneAndUpdate
			.mockResolvedValueOnce({ _id: "n1" })
			.mockResolvedValueOnce({ _id: "n2" })
			.mockResolvedValueOnce(null);

		const now = new Date("2026-12-22T03:00:00.000Z");
		expect(await notificationDispatcher.dispatchDue(now, 10)).toBe(2);
		expect(mocks.findOneAndUpdate).toHaveBeenCalledTimes(3);
		expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
			{
				state: NOTIFICATION_STATE.QUEUED,
				$or: [{ scheduledAt: { $exists: false } }, { scheduledAt: { $lte: now } }],
			},
			{ $set: { state: NOTIFICATION_STATE.SENT } },
			{ new: true, sort: { scheduledAt: 1, createdAt: 1 } },
		);
	});

	it("respects the batch size", async () => {
		mocks.findOneAndUpdate.mockResolvedValue({ _id: "n1" });

		expect(await notificationDispatcher.dispatchDue(new Date(), 2)).toBe(2);
		expect(mocks.findOneAndUpdate).toHaveBeenCalledTimes(2);
	});
});
