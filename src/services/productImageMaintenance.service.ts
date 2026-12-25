import { createHash } from "node:crypto";
import { ProductModel } from "../models/product.model.js";
import { cloudinary } from "../config/cloudinary.js";
import { productImageMaintenanceConfig } from "../config/productImageMaintenance.js";
import { MaintenanceRunModel } from "../models/maintenanceRun.model.js";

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
	secure_url?: string;
}

function isCloudinaryUrl(url: string) {
	return /(^|\/\/)(res\.)?cloudinary\.com\//i.test(url);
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

export async function getProductImageInventory() {
	const resources = await listManagedResources();
	const products = await ProductModel.find({
		"images.0": { $exists: true },
	})
		.select("_id name images updatedAt active hidden")
		.lean();
	const resourceByPublicId = new Map(resources.map((resource) => [resource.public_id, resource]));
	const assignedPublicIds = new Set<string>();
	const assignedImages = products.flatMap((product) =>
		product.images.map((image) => {
			assignedPublicIds.add(image.public_id);
			const resource = resourceByPublicId.get(image.public_id);
			return {
				publicId: image.public_id,
				url: resource?.secure_url ?? image.url,
				createdAt: resource?.created_at ?? null,
				isCloudinary: resource ? true : isCloudinaryUrl(image.url),
				orphan: false,
				product: {
					id: String(product._id),
					name: product.name,
				},
			};
		}),
	);
	return {
		images: [
			...assignedImages,
			...resources
				.filter((resource) => !assignedPublicIds.has(resource.public_id))
				.map((resource) => ({
				publicId: resource.public_id,
				url: resource.secure_url ?? "",
				createdAt: resource.created_at,
				isCloudinary: true,
				orphan: true,
				product: null,
			})),
		],
		recentProducts: products
			.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
			.slice(0, 25)
			.map((product) => ({
					id: String(product._id),
					name: product.name,
					updatedAt: product.updatedAt,
					active: product.active,
					hidden: product.hidden,
					images: product.images.length,
			})),
	};
}

export async function runProductImageMaintenance(
	now = new Date(),
	options: { deleteEnabled?: boolean } = {},
): Promise<ProductImageMaintenanceResult> {
	if (running) throw new Error("PRODUCT-IMAGE-MAINTENANCE-OVERLAPPING");
	running = true;
	const startedAt = new Date();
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

		if (completedReports.has(key)) {
			await recordRun(startedAt, base);
			return base;
		}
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
			await recordRun(startedAt, base);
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
		await recordRun(startedAt, base);
		return base;
	} catch (error) {
		await MaintenanceRunModel.create({
			job: "product-image-orphan-maintenance",
			status: "FAILED",
			dryRun: !(options.deleteEnabled ?? productImageMaintenanceConfig.deleteEnabled),
			scanned: 0,
			candidates: 0,
			deleted: 0,
			skipped: 0,
			failed: 1,
			startedAt,
			completedAt: new Date(),
			error: error instanceof Error ? error.message : "unknown error",
		}).catch(() => undefined);
		throw error;
	} finally {
		running = false;
	}
}

async function recordRun(startedAt: Date, result: ProductImageMaintenanceResult) {
	await MaintenanceRunModel.create({
		job: "product-image-orphan-maintenance",
		reportKey: result.reportKey,
		status: result.failed > 0 ? "FAILED" : "COMPLETED",
		dryRun: result.dryRun,
		scanned: result.scanned,
		candidates: result.candidates,
		deleted: result.deleted,
		skipped: result.skippedRecent + result.skippedReferenced,
		failed: result.failed,
		startedAt,
		completedAt: new Date(),
	});
}

export async function getProductImageMaintenanceStatus() {
	const lastRun = await MaintenanceRunModel.findOne({ job: "product-image-orphan-maintenance" })
		.sort({ completedAt: -1 })
		.lean();
	return {
		config: {
			enabled: productImageMaintenanceConfig.enabled,
			deleteEnabled: productImageMaintenanceConfig.deleteEnabled,
			folder: productImageMaintenanceConfig.folder,
			graceMs: productImageMaintenanceConfig.graceMs,
			batchSize: productImageMaintenanceConfig.batchSize,
		},
		lastRun: lastRun
			? {
					status: lastRun.status,
					reportKey: lastRun.reportKey ?? null,
					dryRun: lastRun.dryRun,
					scanned: lastRun.scanned,
					candidates: lastRun.candidates,
					deleted: lastRun.deleted,
					skipped: lastRun.skipped,
					failed: lastRun.failed,
					startedAt: lastRun.startedAt,
					completedAt: lastRun.completedAt,
					error: lastRun.error ?? null,
				}
			: null,
	};
}

export { productImageMaintenanceConfig };
