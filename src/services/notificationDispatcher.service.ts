import {
	NOTIFICATION_STATE,
	NotificationModel,
	type Notification,
} from "../models/notification.model.js";

const DEFAULT_BATCH_SIZE = 100;

export const notificationDispatcher = {
	dispatchDue: async (now = new Date(), batchSize = DEFAULT_BATCH_SIZE) => {
		let processed = 0;
		while (processed < batchSize) {
			const notification = await NotificationModel.findOneAndUpdate(
				{
					state: NOTIFICATION_STATE.QUEUED,
					$or: [{ scheduledAt: { $exists: false } }, { scheduledAt: { $lte: now } }],
				},
				{ $set: { state: NOTIFICATION_STATE.SENT } },
				{ new: true, sort: { scheduledAt: 1, createdAt: 1 } },
			);
			if (!notification) break;
			processed += 1;
		}
		return processed;
	},
};

export type { Notification };
