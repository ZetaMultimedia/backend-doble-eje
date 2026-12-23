import { FeatureAccessModel, FEATURE_KEY } from "../models/featureAccess.model.js";
import { NotificationModel } from "../models/notification.model.js";
import { UserModel } from "../models/user.model.js";

export async function buildStaleDataReport(now = new Date()) {
	const [duplicateDedupeKeys, featureRecords, expiredEmailTokens, expiredPasswordResetTokens] =
		await Promise.all([
			NotificationModel.aggregate<{ _id: string; count: number }>([
				{ $match: { dedupeKey: { $exists: true, $ne: "" } } },
				{ $group: { _id: "$dedupeKey", count: { $sum: 1 } } },
				{ $match: { count: { $gt: 1 } } },
				{ $sort: { count: -1, _id: 1 } },
			]),
			FeatureAccessModel.find({}, { featureKey: 1, _id: 0 }).lean(),
			UserModel.countDocuments({
				emailVerificationTokenHash: { $exists: true, $ne: null },
				emailVerificationExpiresAt: { $lt: now },
			}),
			UserModel.countDocuments({
				passwordResetTokenHash: { $exists: true, $ne: null },
				passwordResetExpiresAt: { $lt: now },
			}),
		]);

	const expectedFeatureKeys = new Set(Object.values(FEATURE_KEY));
	const storedFeatureKeys = new Set(featureRecords.map((record) => record.featureKey));

	return {
		generatedAt: now.toISOString(),
		duplicateDedupeKeys,
		missingFeatureKeys: [...expectedFeatureKeys].filter((key) => !storedFeatureKeys.has(key)),
		unknownFeatureKeys: [...storedFeatureKeys].filter((key) => !expectedFeatureKeys.has(key)),
		expiredEmailVerificationTokens: expiredEmailTokens,
		expiredPasswordResetTokens,
	};
}
