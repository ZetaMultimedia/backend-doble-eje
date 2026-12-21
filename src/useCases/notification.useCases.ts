import { isValidObjectId } from "mongoose";
import { notificationServices } from "../services/notification.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;

function assertObjectId(value: string) {
	if (!isValidObjectId(value)) throw new Error("NOTIFICATION-ID-INVALID");
}

export const notificationUseCases = {
	listMine: async (userId: string, page = DEFAULT_PAGE, limit = DEFAULT_LIMIT) => {
		const safePage = Number.isInteger(page) && page > 0 ? page : DEFAULT_PAGE;
		const safeLimit = Number.isInteger(limit) && limit > 0 && limit <= 50 ? limit : DEFAULT_LIMIT;
		return notificationServices.listMine(userId, safePage, safeLimit);
	},

	markRead: async (userId: string, notificationId: string) => {
		assertObjectId(notificationId);
		const notification = await notificationServices.markRead(userId, notificationId);
		if (!notification) throw new Error("NOTIFICATION-NOT-FOUND");
		return notification;
	},

	markAllRead: async (userId: string) => {
		const result = await notificationServices.markAllRead(userId);
		return { modified: result.modifiedCount };
	},
};
