import { beforeEach, describe, expect, it, vi } from "vitest";

const { aggregateMock, featureFindMock, userCountMock } = vi.hoisted(() => ({
	aggregateMock: vi.fn(),
	featureFindMock: vi.fn(),
	userCountMock: vi.fn(),
}));

vi.mock("../src/models/notification.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/notification.model.js")>(
		"../src/models/notification.model.js",
	);
	return { ...actual, NotificationModel: { aggregate: aggregateMock } };
});
vi.mock("../src/models/featureAccess.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/featureAccess.model.js")>(
		"../src/models/featureAccess.model.js",
	);
	return { ...actual, FeatureAccessModel: { find: featureFindMock } };
});
vi.mock("../src/models/user.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/user.model.js")>(
		"../src/models/user.model.js",
	);
	return { ...actual, UserModel: { countDocuments: userCountMock } };
});

import { FEATURE_KEY } from "../src/models/featureAccess.model.js";
import { buildStaleDataReport } from "../src/services/staleDataReport.service.js";

describe("stale data report", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		aggregateMock.mockResolvedValue([{ _id: "order:1:payment-pending", count: 2 }]);
		featureFindMock.mockReturnValue({
			lean: vi.fn().mockResolvedValue([{ featureKey: FEATURE_KEY.DIRECT_PURCHASE }, { featureKey: "OLD_FEATURE" }]),
		});
		userCountMock.mockResolvedValueOnce(3).mockResolvedValueOnce(4);
	});

	it("reports duplicates, stale feature keys, and expired token counts without mutating data", async () => {
		const report = await buildStaleDataReport(new Date("2026-01-01T00:00:00.000Z"));

		expect(report).toMatchObject({
			generatedAt: "2026-01-01T00:00:00.000Z",
			duplicateDedupeKeys: [{ _id: "order:1:payment-pending", count: 2 }],
			unknownFeatureKeys: ["OLD_FEATURE"],
			expiredEmailVerificationTokens: 3,
			expiredPasswordResetTokens: 4,
		});
		expect(report.missingFeatureKeys).toContain(FEATURE_KEY.KIT_COMPATIBILITY_UI);
		expect(aggregateMock).toHaveBeenCalledTimes(1);
	});
});
