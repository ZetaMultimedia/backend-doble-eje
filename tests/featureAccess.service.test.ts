import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	FEATURE_AVAILABILITY,
	FEATURE_KEY,
} from "../src/models/featureAccess.model.js";
import { USER_ROLE } from "../src/models/user.model.js";

const findOne = vi.hoisted(() => vi.fn());
const findOneAndUpdate = vi.hoisted(() => vi.fn());

vi.mock("../src/models/featureAccess.model.js", async () => {
	const actual = await vi.importActual<typeof import("../src/models/featureAccess.model.js")>(
		"../src/models/featureAccess.model.js",
	);
	return { ...actual, FeatureAccessModel: { findOne, findOneAndUpdate } };
});

const { featureAccessServices } = await import("../src/services/featureAccess.service.js");

beforeEach(() => {
	findOne.mockReset();
	findOne.mockResolvedValue(null);
	findOneAndUpdate.mockReset();
});

describe("feature access service", () => {
	it("uses safe defaults and availability overrides role permissions", async () => {
		expect(
			await featureAccessServices.canAccess(
				USER_ROLE.ADMIN,
				FEATURE_KEY.KIT_COMPATIBILITY_UI,
				"manage",
			),
		).toBe(true);
		expect(
			await featureAccessServices.canAccess(
				USER_ROLE.CLIENT,
				FEATURE_KEY.KIT_COMPATIBILITY_UI,
				"manage",
			),
		).toBe(false);
		expect(
			await featureAccessServices.canAccess(
				USER_ROLE.ADMIN,
				FEATURE_KEY.WHATSAPP_NOTIFICATIONS,
				"manage",
			),
		).toBe(false);
	});

	it("uses persisted availability and role permissions when configured", async () => {
		findOne.mockResolvedValue({
			featureKey: FEATURE_KEY.DELIVERY_PANEL,
			availability: FEATURE_AVAILABILITY.ACTIVE,
			permissions: [{ role: USER_ROLE.DRIVER, actions: ["read_assigned"] }],
		});

		expect(
			await featureAccessServices.canAccess(
				USER_ROLE.DRIVER,
				FEATURE_KEY.DELIVERY_PANEL,
				"read_assigned",
			),
		).toBe(true);
		expect(
			await featureAccessServices.canAccess(
				USER_ROLE.DRIVER,
				FEATURE_KEY.DELIVERY_PANEL,
				"update_delivery_status",
			),
		).toBe(false);
	});

	it("throws distinct errors for unavailable and forbidden features", async () => {
		await expect(
			featureAccessServices.assertAccess(
				USER_ROLE.CLIENT,
				FEATURE_KEY.DIRECT_PURCHASE,
				"buy",
			),
		).rejects.toThrow("FEATURE-UNAVAILABLE");

		await expect(
			featureAccessServices.assertAccess(
				USER_ROLE.CLIENT,
				FEATURE_KEY.KIT_COMPATIBILITY_UI,
				"manage",
			),
		).rejects.toThrow("FEATURE-FORBIDDEN");
	});

	it("preserves Master Admin access to the pairing feature", async () => {
		expect(
			await featureAccessServices.canAccess(
				USER_ROLE.MASTER_ADMIN,
				FEATURE_KEY.FEATURE_ROLE_PERMISSIONS,
				"manage",
			),
		).toBe(true);

		await expect(
			featureAccessServices.update(FEATURE_KEY.FEATURE_ROLE_PERMISSIONS, {
				availability: FEATURE_AVAILABILITY.DISABLED,
				permissions: { [USER_ROLE.MASTER_ADMIN]: ["manage"] },
			}),
		).rejects.toThrow("FEATURE-PERMISSION-LOCKOUT");
		await expect(
			featureAccessServices.update(FEATURE_KEY.FEATURE_ROLE_PERMISSIONS, {
				availability: FEATURE_AVAILABILITY.ACTIVE,
				permissions: {},
			}),
		).rejects.toThrow("FEATURE-PERMISSION-LOCKOUT");
	});

	it("rejects malformed runtime update payloads", async () => {
		await expect(
			featureAccessServices.update("UNKNOWN" as never, {} as never),
		).rejects.toThrow("FEATURE-PERMISSION-INVALID");
		await expect(
			featureAccessServices.update(FEATURE_KEY.DELIVERY_PANEL, null as never),
		).rejects.toThrow("FEATURE-PERMISSION-INVALID");
		await expect(
			featureAccessServices.update(FEATURE_KEY.DELIVERY_PANEL, {
				availability: "ACTIVE",
				permissions: { [USER_ROLE.DRIVER]: "read_assigned" },
			} as never),
		).rejects.toThrow("FEATURE-PERMISSION-INVALID");
		await expect(
			featureAccessServices.update(FEATURE_KEY.DELIVERY_PANEL, {
				availability: "NOT_A_STATE",
				permissions: {},
			} as never),
		).rejects.toThrow("FEATURE-PERMISSION-INVALID");
		await expect(
			featureAccessServices.update(FEATURE_KEY.DELIVERY_PANEL, {
				availability: FEATURE_AVAILABILITY.ACTIVE,
				permissions: {},
				admin: true,
			} as never),
		).rejects.toThrow("FEATURE-PERMISSION-INVALID");
	});
});
