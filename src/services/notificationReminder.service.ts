import { CouponModel } from "../models/coupon.model.js";
import { NOTIFICATION_EVENT, NotificationModel } from "../models/notification.model.js";
import { ORDER_STATUS, OrderModel } from "../models/order.model.js";
import { notificationEventService } from "./notificationEvent.service.js";

const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;

async function emitOnce(
	dedupeKey: string,
	payload: Parameters<typeof notificationEventService.emit>[0],
) {
	if (await NotificationModel.exists({ dedupeKey })) return false;
	try {
		await notificationEventService.emit({ ...payload, dedupeKey });
		return true;
	} catch (error) {
		if ((error as { code?: number })?.code === 11000) return false;
		throw error;
	}
}

function dayBounds(now: Date) {
	const start = new Date(now);
	start.setUTCHours(0, 0, 0, 0);
	const end = new Date(start);
	end.setUTCDate(end.getUTCDate() + 1);
	return { start, end };
}

export const notificationReminderService = {
	generate: async (now = new Date()) => {
		const { start, end } = dayBounds(now);
		const expiringBefore = new Date(now.getTime() + REMINDER_WINDOW_MS);
		let generated = 0;

		const [scheduledOrders, unscheduledOrders, expiringCoupons] = await Promise.all([
			OrderModel.find({
				status: ORDER_STATUS.SCHEDULED,
				scheduled_delivery_date: { $gte: start, $lt: end },
			}),
			OrderModel.find({
				status: { $in: [ORDER_STATUS.PENDING, ORDER_STATUS.PREPARING] },
				scheduled_delivery_date: { $exists: false },
			}),
			CouponModel.find({
				active: true,
				userId: { $ne: null },
				expiration: { $gt: now, $lte: expiringBefore },
			}),
		]);

		for (const order of scheduledOrders) {
			if (
				await emitOnce(`order:${String(order._id)}:shipping-same-day:${start.toISOString().slice(0, 10)}`, {
					userId: String(order.user_id),
					event: NOTIFICATION_EVENT.SHIPPING_SAME_DAY,
					data: {
						orderId: String(order._id),
						scheduledDeliveryDate: new Date(order.scheduled_delivery_date!).toISOString(),
					},
				})
			) generated += 1;
		}

		for (const order of unscheduledOrders) {
			if (
				await emitOnce(`order:${String(order._id)}:unscheduled`, {
					userId: String(order.user_id),
					event: NOTIFICATION_EVENT.ORDER_UNSCHEDULED,
					data: { orderId: String(order._id) },
				})
			) generated += 1;
		}

		for (const coupon of expiringCoupons) {
			if (
				await emitOnce(`coupon:${String(coupon._id)}:expiring:${coupon.expiration.toISOString().slice(0, 10)}`, {
					userId: String(coupon.userId),
					event: NOTIFICATION_EVENT.COUPON_EXPIRING,
					data: {
						couponCode: coupon.name,
						expiration: coupon.expiration.toISOString(),
					},
				})
			) generated += 1;
		}

		return generated;
	},
};
