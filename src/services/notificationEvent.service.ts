import {
	NOTIFICATION_CHANNEL,
	NOTIFICATION_EVENT,
	type Notification,
} from "../models/notification.model.js";
import { isValidObjectId, Types } from "mongoose";
import { userServices } from "./user.service.js";
import { notificationServices } from "./notification.service.js";
import { isEmailConfigured } from "../config/email.config.js";

type EventPayload = {
	userId: string;
	event: NOTIFICATION_EVENT;
	data?: Record<string, unknown>;
	scheduledAt?: Date;
	dedupeKey?: string;
};

const EVENT_COPY: Record<NOTIFICATION_EVENT, { title: string; body: string }> = {
	[NOTIFICATION_EVENT.SHIPPING_SCHEDULED]: {
		title: "Entrega programada",
		body: "Tu pedido tiene una entrega programada.",
	},
	[NOTIFICATION_EVENT.SHIPPING_SAME_DAY]: {
		title: "Entrega hoy",
		body: "Recordatorio: tu pedido se entrega hoy.",
	},
	[NOTIFICATION_EVENT.PAYMENT_PENDING]: {
		title: "Pago pendiente",
		body: "Tu pedido tiene un pago pendiente de confirmación.",
	},
	[NOTIFICATION_EVENT.PAYMENT_APPROVED]: {
		title: "Pago aprobado",
		body: "El pago de tu pedido fue aprobado.",
	},
	[NOTIFICATION_EVENT.PAYMENT_REJECTED]: {
		title: "Pago rechazado",
		body: "El pago de tu pedido fue rechazado. Revisá el motivo en el detalle.",
	},
	[NOTIFICATION_EVENT.ORDER_UNSCHEDULED]: {
		title: "Pedido sin programar",
		body: "Tu pedido todavía necesita una fecha de entrega.",
	},
	[NOTIFICATION_EVENT.COUPON_RELEASED]: {
		title: "Nuevo cupón disponible",
		body: "Hay un nuevo cupón disponible para vos.",
	},
	[NOTIFICATION_EVENT.COUPON_EXPIRING]: {
		title: "Cupón por vencer",
		body: "Uno de tus cupones está por vencer.",
	},
	[NOTIFICATION_EVENT.VISIT_CONFIRMED]: {
		title: "Visita confirmada",
		body: "Tu visita fue confirmada.",
	},
	[NOTIFICATION_EVENT.VISIT_SAME_DAY]: {
		title: "Visita hoy",
		body: "Recordatorio: tu visita está programada para hoy.",
	},
};

function enabledChannels(preferences: {
	channels: { inApp: boolean; email: boolean; push: boolean; whatsapp: boolean };
}) {
	return [
		preferences.channels.inApp ? NOTIFICATION_CHANNEL.IN_APP : undefined,
		preferences.channels.email && isEmailConfigured() ? NOTIFICATION_CHANNEL.EMAIL : undefined,
		preferences.channels.push ? NOTIFICATION_CHANNEL.PUSH : undefined,
		preferences.channels.whatsapp ? NOTIFICATION_CHANNEL.WHATSAPP : undefined,
	].filter((channel): channel is NOTIFICATION_CHANNEL => channel !== undefined);
}

export const notificationEventService = {
	emit: async (payload: EventPayload): Promise<Notification | null> => {
		if (!isValidObjectId(payload.userId)) throw new Error("USER-ID-INVALID");
		const user = await userServices.findById(payload.userId);
		if (!user) throw new Error("USER-NOT-FOUND");

		const preferences = user.notificationPreferences;
		if (!preferences?.events?.[payload.event]) return null;

		const channels = enabledChannels(preferences);
		if (channels.length === 0) return null;

		const copy = EVENT_COPY[payload.event];
		const data = payload.data ?? {};
		return notificationServices.create({
			userId: new Types.ObjectId(payload.userId),
			event: payload.event,
			title: copy.title,
			body: copy.body,
			data,
			channels,
			scheduledAt: payload.scheduledAt,
			dedupeKey: payload.dedupeKey,
		});
	},
};
