import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOTIFICATION_STATE } from "../src/models/notification.model.js";

const mocks = vi.hoisted(() => ({
	findOneAndUpdate: vi.fn(),
	updateOne: vi.fn(),
	findById: vi.fn(),
	send: vi.fn(),
}));

vi.mock("../src/models/notification.model.js", () => ({
	NOTIFICATION_CHANNEL: { EMAIL: "EMAIL", IN_APP: "IN_APP" },
	NOTIFICATION_STATE: { QUEUED: "QUEUED", PROCESSING: "PROCESSING", SENT: "SENT", FAILED: "FAILED" },
	NotificationModel: { findOneAndUpdate: mocks.findOneAndUpdate, updateOne: mocks.updateOne },
}));
vi.mock("../src/config/email.config.js", () => ({ isEmailConfigured: () => false }));
vi.mock("../src/services/email.service.js", () => ({ emailService: { send: mocks.send } }));
vi.mock("../src/services/user.service.js", () => ({ userServices: { findById: mocks.findById } }));

const { notificationDispatcher } = await import("../src/services/notificationDispatcher.service.js");

beforeEach(() => {
	vi.clearAllMocks();
	mocks.updateOne.mockResolvedValue({ modifiedCount: 1 });
});

describe("notification dispatcher", () => {
	it("claims due queued notifications atomically until the batch is empty", async () => {
		mocks.findOneAndUpdate
			.mockResolvedValueOnce({ _id: "n1", channels: ["IN_APP"] })
			.mockResolvedValueOnce({ _id: "n2", channels: ["IN_APP"] })
			.mockResolvedValueOnce(null);

		const now = new Date("2026-12-22T03:00:00.000Z");
		expect(await notificationDispatcher.dispatchDue(now, 10)).toBe(2);
		expect(mocks.findOneAndUpdate).toHaveBeenCalledTimes(3);
		expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
			{
				state: NOTIFICATION_STATE.QUEUED,
				$or: [{ scheduledAt: { $exists: false } }, { scheduledAt: { $lte: now } }],
				channels: { $ne: "EMAIL" },
			},
			{ $set: { state: NOTIFICATION_STATE.PROCESSING } },
			{ returnDocument: "after", sort: { scheduledAt: 1, createdAt: 1 } },
		);
		expect(mocks.updateOne).toHaveBeenCalledTimes(2);
	});

	it("respects the batch size", async () => {
		mocks.findOneAndUpdate.mockResolvedValue({ _id: "n1", channels: ["IN_APP"] });

		expect(await notificationDispatcher.dispatchDue(new Date(), 2)).toBe(2);
		expect(mocks.findOneAndUpdate).toHaveBeenCalledTimes(2);
	});

	it("delivers configured email and marks failures without retrying in the same pass", async () => {
		const config = await import("../src/config/email.config.js");
		vi.spyOn(config, "isEmailConfigured").mockReturnValue(true);
		mocks.findOneAndUpdate
			.mockResolvedValueOnce({ _id: "email-1", userId: "user-1", channels: ["EMAIL"], title: "Aviso", body: "Texto" })
			.mockResolvedValueOnce(null);
		mocks.findById.mockResolvedValue({ email: "ana@example.com" });
		mocks.send.mockRejectedValue(new Error("SMTP-DOWN"));

		expect(await notificationDispatcher.dispatchDue()).toBe(1);
		expect(mocks.send).toHaveBeenCalledWith({
			to: "ana@example.com",
			subject: "Aviso",
			text: "Texto",
		});
		expect(mocks.updateOne).toHaveBeenCalledWith(
			{ _id: "email-1", state: NOTIFICATION_STATE.PROCESSING },
			{ $set: { state: NOTIFICATION_STATE.FAILED } },
		);
	});
});
