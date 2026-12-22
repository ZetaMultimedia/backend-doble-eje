import { CategoryModel } from "../models/category.model.js";
import { ProductModel } from "../models/product.model.js";

const DEFAULT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 100;

function positiveEnvNumber(name: string, fallback: number) {
	const value = Number(process.env[name]);
	return Number.isFinite(value) && value > 0 ? value : fallback;
}

export async function runPendingDeletionMaintenance(now = new Date()) {
	const retentionMs = positiveEnvNumber("PENDING_DELETION_RETENTION_MS", DEFAULT_RETENTION_MS);
	const batchSize = Math.floor(positiveEnvNumber("PENDING_DELETION_BATCH_SIZE", DEFAULT_BATCH_SIZE));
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
	for (const category of candidates) {
		const references = await ProductModel.countDocuments({ category_id: category._id });
		if (references > 0) {
			retained += 1;
			continue;
		}
		const result = await CategoryModel.deleteOne({
			_id: category._id,
			isActive: false,
			pendingDeletion: true,
		});
		deleted += result.deletedCount;
	}

	return { scanned: candidates.length, deleted, retained };
}
