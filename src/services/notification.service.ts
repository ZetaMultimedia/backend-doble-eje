import { NotificationModel, type Notification } from "../models/notification.model.js";

const notificationServices = {
	create: async (data: Omit<Notification, "createdAt" | "updatedAt" | "state">) =>
		NotificationModel.create(data),

	listMine: async (userId: string, page: number, limit: number) => {
		const skip = (page - 1) * limit;
		const filter = {
			userId,
			$or: [{ scheduledAt: { $exists: false } }, { scheduledAt: { $lte: new Date() } }],
		};
		const [items, total, unread] = await Promise.all([
			NotificationModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
			NotificationModel.countDocuments(filter),
			NotificationModel.countDocuments({ ...filter, readAt: { $exists: false } }),
		]);
		return { items, total, unread };
	},

	markRead: async (userId: string, notificationId: string) =>
		NotificationModel.findOneAndUpdate(
			{ _id: notificationId, userId },
			{ $set: { readAt: new Date() } },
			{ returnDocument: "after", runValidators: true },
		),

	markAllRead: async (userId: string) =>
		NotificationModel.updateMany(
			{ userId, readAt: { $exists: false } },
			{ $set: { readAt: new Date() } },
		),
};

export { notificationServices };
