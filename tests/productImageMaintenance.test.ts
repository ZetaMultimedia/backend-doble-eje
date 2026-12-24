import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	resources: [] as { public_id: string; created_at: string }[],
	referenced: [] as string[],
	destroy: vi.fn(),
	runs: [] as object[],
}));

vi.mock("../src/models/product.model.js", () => ({
	ProductModel: {
		distinct: vi.fn(async () => state.referenced),
	},
}));

vi.mock("../src/models/maintenanceRun.model.js", () => ({
	MaintenanceRunModel: {
		create: vi.fn(async (run: object) => {
			state.runs.push(run);
			return run;
		}),
		findOne: vi.fn(() => ({
			sort: vi.fn().mockReturnValue({
				lean: vi.fn().mockResolvedValue(null),
			}),
		})),
	},
}));

vi.mock("../src/config/cloudinary.js", () => ({
	cloudinary: {
		api: { resources: vi.fn(async () => ({ resources: state.resources })) },
		uploader: { destroy: state.destroy },
	},
}));

vi.mock("../src/config/productImageMaintenance.js", () => ({
	productImageMaintenanceConfig: {
		folder: "doble-eje/staging/product-images",
		graceMs: 24 * 60 * 60 * 1000,
		batchSize: 100,
		enabled: true,
		deleteEnabled: false,
	},
}));

const { productImageMaintenanceConfig } = await import("../src/config/productImageMaintenance.js");
const { runProductImageMaintenance } = await import("../src/services/productImageMaintenance.service.js");

beforeEach(() => {
	state.resources = [];
	state.referenced = [];
	state.destroy.mockReset();
	state.destroy.mockResolvedValue({ result: "ok" });
	state.runs = [];
	productImageMaintenanceConfig.deleteEnabled = false;
});

describe("product image orphan maintenance", () => {
	it("reports only old unreferenced assets in the managed folder without deleting in preview mode", async () => {
		const now = new Date("2026-12-24T12:00:00.000Z");
		state.resources = [
			{
				public_id: "doble-eje/staging/product-images/old-orphan",
				created_at: "2026-12-20T12:00:00.000Z",
			},
			{
				public_id: "doble-eje/staging/product-images/recent-orphan",
				created_at: "2026-12-24T11:30:00.000Z",
			},
			{
				public_id: "doble-eje/staging/product-images/assigned",
				created_at: "2026-12-20T12:00:00.000Z",
			},
			{ public_id: "doble-eje/staging/receipts/not-managed", created_at: "2026-12-20T12:00:00.000Z" },
		];
		state.referenced = ["doble-eje/staging/product-images/assigned"];

		const report = await runProductImageMaintenance(now);

		expect(report).toMatchObject({
			scanned: 3,
			referenced: 1,
			candidates: 1,
			skippedRecent: 1,
			skippedReferenced: 1,
			wouldDelete: 1,
			deleted: 0,
			dryRun: true,
		});
		expect(state.destroy).not.toHaveBeenCalled();
	});

	it("deletes bounded old orphans only when deletion is explicitly enabled", async () => {
		productImageMaintenanceConfig.deleteEnabled = true;
		state.resources = [
			{
				public_id: "doble-eje/staging/product-images/old-orphan-2",
				created_at: "2026-12-20T12:00:00.000Z",
			},
		];

		const report = await runProductImageMaintenance(new Date("2026-12-24T12:00:00.000Z"));

		expect(report.deleted).toBe(1);
		expect(report.dryRun).toBe(false);
		expect(state.destroy).toHaveBeenCalledWith(
			"doble-eje/staging/product-images/old-orphan-2",
			expect.objectContaining({ resource_type: "image", type: "upload" }),
		);
	});
});
