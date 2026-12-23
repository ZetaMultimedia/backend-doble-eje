import { model, Schema, Types } from "mongoose";

enum NOTIFICATION_EVENT {
	SHIPPING_SCHEDULED = "SHIPPING_SCHEDULED",
	SHIPPING_SAME_DAY = "SHIPPING_SAME_DAY",
	PAYMENT_PENDING = "PAYMENT_PENDING",
	PAYMENT_APPROVED = "PAYMENT_APPROVED",
	PAYMENT_REJECTED = "PAYMENT_REJECTED",
	ORDER_UNSCHEDULED = "ORDER_UNSCHEDULED",
	COUPON_RELEASED = "COUPON_RELEASED",
	COUPON_EXPIRING = "COUPON_EXPIRING",
	VISIT_CONFIRMED = "VISIT_CONFIRMED",
	VISIT_SAME_DAY = "VISIT_SAME_DAY",
}

enum NOTIFICATION_CHANNEL {
	IN_APP = "IN_APP",
	EMAIL = "EMAIL",
	PUSH = "PUSH",
	WHATSAPP = "WHATSAPP",
}

enum NOTIFICATION_STATE {
	QUEUED = "QUEUED",
	PROCESSING = "PROCESSING",
	SENT = "SENT",
	FAILED = "FAILED",
}

interface Notification {
	userId: Types.ObjectId;
	event: NOTIFICATION_EVENT;
	title: string;
	body: string;
	data: Record<string, unknown>;
	channels: NOTIFICATION_CHANNEL[];
	state: NOTIFICATION_STATE;
	scheduledAt?: Date;
	readAt?: Date;
	dedupeKey?: string;
	createdAt: Date;
	updatedAt: Date;
}

const notificationSchema = new Schema<Notification>(
	{
		userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
		event: { type: String, enum: Object.values(NOTIFICATION_EVENT), required: true },
		title: { type: String, required: true, trim: true, maxlength: 160 },
		body: { type: String, required: true, trim: true, maxlength: 1000 },
		data: { type: Schema.Types.Mixed, default: {} },
		channels: {
			type: [{ type: String, enum: Object.values(NOTIFICATION_CHANNEL) }],
			required: true,
			validate: {
				validator: (channels: NOTIFICATION_CHANNEL[]) => channels.length > 0,
				message: "Una notificación debe tener al menos un canal",
			},
		},
		state: {
			type: String,
			enum: Object.values(NOTIFICATION_STATE),
			default: NOTIFICATION_STATE.QUEUED,
			required: true,
		},
		scheduledAt: { type: Date },
		readAt: { type: Date },
		dedupeKey: { type: String, trim: true, maxlength: 200 },
	},
	{ timestamps: true },
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ state: 1, scheduledAt: 1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

const NotificationModel = model<Notification>("Notification", notificationSchema, "Notifications");

export type { Notification };
export {
	NOTIFICATION_CHANNEL,
	NOTIFICATION_EVENT,
	NOTIFICATION_STATE,
	NotificationModel,
};
