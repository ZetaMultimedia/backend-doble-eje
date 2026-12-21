import { body } from "express-validator";
import { NOTIFICATION_EVENT } from "../models/notification.model.js";

const CHANNEL_KEYS = ["inApp", "email", "push", "whatsapp"] as const;
const EVENT_KEYS = Object.values(NOTIFICATION_EVENT);

function objectWithBooleanKeys(allowedKeys: readonly string[]) {
	return (value: unknown) => {
		if (!value || typeof value !== "object" || Array.isArray(value)) return false;
		const entries = Object.entries(value);
		return entries.every(
			([key, entry]) => allowedKeys.includes(key) && typeof entry === "boolean",
		);
	};
}

function isValidTimezone(value: unknown) {
	if (value === "UTC") return true;
	if (typeof value !== "string") return false;
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
		return true;
	} catch {
		return false;
	}
}

const notificationPreferencesBody = [
	body("channels")
		.optional()
		.custom(objectWithBooleanKeys(CHANNEL_KEYS))
		.withMessage("Los canales de notificación son inválidos"),
	body("events")
		.optional()
		.custom(objectWithBooleanKeys(EVENT_KEYS))
		.withMessage("Los eventos de notificación son inválidos"),
	body("timezone")
		.optional()
		.isString()
		.trim()
		.isLength({ min: 1, max: 100 })
		.custom(isValidTimezone)
		.withMessage("La zona horaria es inválida"),
	body().custom((value) => {
		return (
			value &&
			typeof value === "object" &&
			Object.keys(value).length > 0 &&
			Object.keys(value).every((key) => ["channels", "events", "timezone"].includes(key))
		);
	}).withMessage("Solo se pueden actualizar preferencias de notificación"),
];

export { notificationPreferencesBody };
