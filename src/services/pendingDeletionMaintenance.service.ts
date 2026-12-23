import { CategoryModel } from "../models/category.model.js";
import { CouponModel } from "../models/coupon.model.js";
import { ProductModel } from "../models/product.model.js";
import { OrderModel } from "../models/order.model.js";
import { ZoneModel } from "../models/zone.model.js";
import { KitModel } from "../models/kit.model.js";

const DEFAULT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 100;

function positiveEnvNumber(name: string, fallback: number) {
	const value = Number(process.env[name]);
	return Number.isFinite(value) && value > 0 ? value : fallback;
}

export async function runPendingDeletionMaintenance(now = new Date()) {
	const retentionMs = positiveEnvNumber("PENDING_DELETION_RETENTION_MS", DEFAULT_RETENTION_MS);
	const batchSize = Math.floor(positiveEnvNumber("PENDING_DELETION_BATCH_SIZE", DEFAULT_BATCH_SIZE));
	const dryRun = process.env.PENDING_DELETION_MAINTENANCE_DRY_RUN === "true";
	const cutoff = new Date(now.getTime() - retentionMs);
	const candidates = await CategoryModel.find({
		isActive: false,
		pendingDeletion: true,
		pendingDeletionRequestedAt: { $lte: cutoff },
	})
		.sort({ pendingDeletionRequestedAt: 1 })
		.limit(batchSize)
		.select("_id");

	let deleted = 0;
	let retained = 0;
	let wouldDelete = 0;
	for (const category of candidates) {
		const references = await ProductModel.countDocuments({ category_id: category._id });
		if (references > 0) {
			retained += 1;
			continue;
		}
		if (dryRun) {
			wouldDelete += 1;
			continue;
		}
		const result = await CategoryModel.deleteOne({
			_id: category._id,
			isActive: false,
			pendingDeletion: true,
		});
		deleted += result.deletedCount;
	}

	const couponCandidates = await CouponModel.find({
		active: false,
		pendingDeletion: true,
		pendingDeletionRequestedAt: { $lte: cutoff },
	})
		.sort({ pendingDeletionRequestedAt: 1 })
		.limit(batchSize)
		.select("_id name");

	for (const coupon of couponCandidates) {
		const references = await OrderModel.countDocuments({ coupon: coupon.name });
		if (references > 0) {
			retained += 1;
			continue;
		}
		if (dryRun) {
			wouldDelete += 1;
			continue;
		}
		const result = await CouponModel.deleteOne({
			_id: coupon._id,
			active: false,
			pendingDeletion: true,
		});
		deleted += result.deletedCount;
	}

	const zoneCandidates = await ZoneModel.find({
		active: false,
		pendingDeletion: true,
		pendingDeletionRequestedAt: { $lte: cutoff },
	})
		.sort({ pendingDeletionRequestedAt: 1 })
		.limit(batchSize)
		.select("_id");

	for (const zone of zoneCandidates) {
		const references = await OrderModel.countDocuments({ delivery_zone_id: zone._id });
		if (references > 0) {
			retained += 1;
			continue;
		}
		if (dryRun) {
			wouldDelete += 1;
			continue;
		}
		const result = await ZoneModel.deleteOne({
			_id: zone._id,
			active: false,
			pendingDeletion: true,
		});
		deleted += result.deletedCount;
	}

	const productCandidates = await ProductModel.find({
		active: false,
		pendingDeletion: true,
		pendingDeletionRequestedAt: { $lte: cutoff },
	})
		.sort({ pendingDeletionRequestedAt: 1 })
		.limit(batchSize)
		.select("_id");

	for (const product of productCandidates) {
		const productId = product._id;
		const [orderReferences, kitReferences, couponReferences] = await Promise.all([
			OrderModel.countDocuments({ "items.product_id": productId }),
			KitModel.countDocuments({ "components.product_id": productId }),
			CouponModel.countDocuments({ productIds: productId }),
		]);
		if (orderReferences + kitReferences + couponReferences > 0) {
			retained += 1;
			continue;
		}
		if (dryRun) {
			wouldDelete += 1;
			continue;
		}
		const result = await ProductModel.deleteOne({
			_id: productId,
			active: false,
			pendingDeletion: true,
		});
		deleted += result.deletedCount;
	}

	return {
		scanned: candidates.length + couponCandidates.length + zoneCandidates.length + productCandidates.length,
		deleted,
		retained,
		wouldDelete,
		dryRun,
	};
}
