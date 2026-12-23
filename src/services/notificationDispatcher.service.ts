import {
	NOTIFICATION_CHANNEL,
	NOTIFICATION_STATE,
	NotificationModel,
	type Notification,
} from "../models/notification.model.js";
import { isEmailConfigured } from "../config/email.config.js";
import { emailService } from "./email.service.js";
import { userServices } from "./user.service.js";

const DEFAULT_BATCH_SIZE = 100;

export const notificationDispatcher = {
	dispatchDue: async (now = new Date(), batchSize = DEFAULT_BATCH_SIZE) => {
		let processed = 0;
		while (processed < batchSize) {
			const emailConfigured = isEmailConfigured();
			const notification = await NotificationModel.findOneAndUpdate(
				{
					state: NOTIFICATION_STATE.QUEUED,
					$or: [{ scheduledAt: { $exists: false } }, { scheduledAt: { $lte: now } }],
					...(emailConfigured ? {} : { channels: { $ne: NOTIFICATION_CHANNEL.EMAIL } }),
				},
				{ $set: { state: NOTIFICATION_STATE.PROCESSING } },
				{ returnDocument: "after", sort: { scheduledAt: 1, createdAt: 1 } },
			);
			if (!notification) break;
			processed += 1;
			try {
				if (notification.channels.includes(NOTIFICATION_CHANNEL.EMAIL)) {
					const user = await userServices.findById(String(notification.userId));
					if (!user?.email) throw new Error("NOTIFICATION-EMAIL-RECIPIENT-MISSING");
					await emailService.send({
						to: user.email,
						subject: notification.title,
						text: notification.body,
					});
				}
				await NotificationModel.updateOne(
					{ _id: notification._id, state: NOTIFICATION_STATE.PROCESSING },
					{ $set: { state: NOTIFICATION_STATE.SENT } },
				);
			} catch (error) {
				await NotificationModel.updateOne(
					{ _id: notification._id, state: NOTIFICATION_STATE.PROCESSING },
					{ $set: { state: NOTIFICATION_STATE.FAILED } },
				);
				console.error("Error al entregar notificación", error);
			}
		}
		return processed;
	},
};

export type { Notification };
