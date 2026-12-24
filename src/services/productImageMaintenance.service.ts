import { createHash } from "node:crypto";
import { ProductModel } from "../models/product.model.js";
import { cloudinary } from "../config/cloudinary.js";
import { productImageMaintenanceConfig } from "../config/productImageMaintenance.js";

let running = false;
const completedReports = new Set<string>();

interface ProductImageMaintenanceResult {
	reportKey: string;
	folder: string;
	scanned: number;
	referenced: number;
	candidates: number;
	deleted: number;
	skippedRecent: number;
	skippedReferenced: number;
	failed: number;
	wouldDelete: number;
	dryRun: boolean;
}

interface ManagedResource {
	public_id: string;
	created_at: string;
}

function reportKey(folder: string, cutoff: Date, resources: ManagedResource[], deleteEnabled: boolean) {
	return createHash("sha256")
		.update(JSON.stringify({
			folder,
			cutoff: cutoff.toISOString(),
			deleteEnabled,
			publicIds: resources.map((resource) => resource.public_id).sort(),
		}))
		.digest("hex");
}

function resourceCreatedAt(resource: ManagedResource) {
	const value = Date.parse(resource.created_at);
	return Number.isNaN(value) ? new Date(0) : new Date(value);
}

async function listManagedResources(): Promise<ManagedResource[]> {
	const result = await cloudinary.api.resources({
		type: "upload",
		prefix: `${productImageMaintenanceConfig.folder}/`,
		max_results: productImageMaintenanceConfig.batchSize,
	});
	return (result.resources ?? []).filter(
		(resource: ManagedResource) => resource.public_id.startsWith(`${productImageMaintenanceConfig.folder}/`),
	);
}

export async function runProductImageMaintenance(
	now = new Date(),
	options: { deleteEnabled?: boolean } = {},
): Promise<ProductImageMaintenanceResult> {
	if (running) throw new Error("PRODUCT-IMAGE-MAINTENANCE-OVERLAPPING");
	running = true;
	try {
		const cutoff = new Date(now.getTime() - productImageMaintenanceConfig.graceMs);
		const resources = await listManagedResources();
		const publicIds = resources.map((resource) => resource.public_id);
		const referencedIds = new Set(
			(await ProductModel.distinct("images.public_id", { "images.public_id": { $in: publicIds } })).map(String),
		);
		const deleteEnabled = options.deleteEnabled ?? productImageMaintenanceConfig.deleteEnabled;
		const key = reportKey(productImageMaintenanceConfig.folder, cutoff, resources, deleteEnabled);
		const base = {
			reportKey: key,
			folder: productImageMaintenanceConfig.folder,
			scanned: resources.length,
			referenced: referencedIds.size,
			candidates: 0,
			deleted: 0,
			skippedRecent: 0,
			skippedReferenced: 0,
			failed: 0,
			wouldDelete: 0,
			dryRun: !deleteEnabled,
		};

		if (completedReports.has(key)) return base;
		const candidates = resources.filter((resource) => {
			if (referencedIds.has(resource.public_id)) {
				base.skippedReferenced += 1;
				return false;
			}
			if (resourceCreatedAt(resource) > cutoff) {
				base.skippedRecent += 1;
				return false;
			}
			return true;
		});
		base.candidates = candidates.length;
		if (!deleteEnabled) {
			base.wouldDelete = candidates.length;
			completedReports.add(key);
			return base;
		}

		for (const resource of candidates) {
			try {
				const result = await cloudinary.uploader.destroy(resource.public_id, {
					resource_type: "image",
					type: "upload",
					invalidate: true,
				});
				if (result.result === "ok" || result.result === "not found") base.deleted += 1;
				else base.failed += 1;
			} catch {
				base.failed += 1;
			}
		}
		if (base.failed === 0) completedReports.add(key);
		return base;
	} finally {
		running = false;
	}
}

export { productImageMaintenanceConfig };
