import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	update: vi.fn(),
	emit: vi.fn(),
}));

vi.mock("../src/services/inquiry.service.js", () => ({
	inquiryServices: { update: state.update },
}));

vi.mock("../src/services/inquiryAttachmentStorage.service.js", () => ({
	inquiryAttachmentStorage: {
		upload: vi.fn(),
		remove: vi.fn(),
	},
}));

vi.mock("../src/services/notificationEvent.service.js", () => ({
	notificationEventService: { emit: state.emit },
}));

const { inquiryUseCases } = await import("../src/useCases/inquiry.useCases.js");
const { INQUIRY_STATUS } = await import("../src/models/inquiry.model.js");
const inquiryId = new Types.ObjectId();
const userId = new Types.ObjectId();

beforeEach(() => {
	vi.clearAllMocks();
	state.update.mockResolvedValue({
		_id: inquiryId,
		userId,
		status: INQUIRY_STATUS.VISIT_SCHEDULED,
	});
	state.emit.mockResolvedValue(null);
});

describe("inquiry visit notification integration", () => {
	it("emits a confirmation notification for an owned scheduled visit", async () => {
		const scheduledVisitAt = new Date("2026-12-30T14:00:00.000Z");

		await inquiryUseCases.update(inquiryId.toString(), { scheduledVisitAt });

		expect(state.emit).toHaveBeenCalledWith({
			userId: userId.toString(),
			event: "VISIT_CONFIRMED",
			data: {
				inquiryId: inquiryId.toString(),
				scheduledVisitAt: scheduledVisitAt.toISOString(),
			},
			scheduledAt: scheduledVisitAt,
			dedupeKey: `visit:${inquiryId.toString()}:${scheduledVisitAt.toISOString()}`,
		});
	});

	it("does not emit for anonymous inquiries", async () => {
		state.update.mockResolvedValue({ _id: inquiryId, status: INQUIRY_STATUS.VISIT_SCHEDULED });

		await inquiryUseCases.update(inquiryId.toString(), {
			scheduledVisitAt: new Date("2026-12-30T14:00:00.000Z"),
		});

		expect(state.emit).not.toHaveBeenCalled();
	});

	it("does not fail the inquiry update when notification creation fails", async () => {
		state.emit.mockRejectedValue(new Error("notification unavailable"));

		await expect(
			inquiryUseCases.update(inquiryId.toString(), {
				scheduledVisitAt: new Date("2026-12-30T14:00:00.000Z"),
			}),
		).resolves.toMatchObject({ _id: inquiryId });
	});
});
