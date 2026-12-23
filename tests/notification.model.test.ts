import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
	NOTIFICATION_CHANNEL,
	NOTIFICATION_EVENT,
	NOTIFICATION_STATE,
	NotificationModel,
} from "../src/models/notification.model.js";
import { USER_ROLE, UserModel } from "../src/models/user.model.js";

describe("notification models", () => {
	it("defaults user preferences to in-app/email and enables all event preferences", () => {
		const user = new UserModel({
			firstName: "Ana",
			lastName: "Gómez",
			email: "ana@test.com",
			passwordHash: "hash",
			role: USER_ROLE.CLIENT,
		});

		expect(user.notificationPreferences.channels).toMatchObject({
			inApp: true,
			email: true,
			push: false,
			whatsapp: false,
		});
		expect(user.notificationPreferences.timezone).toBe("UTC");
		expect(Object.values(user.notificationPreferences.events).every(Boolean)).toBe(true);
	});

	it("defaults a notification to queued state and validates its contract", async () => {
		const notification = new NotificationModel({
			userId: new Types.ObjectId(),
			event: NOTIFICATION_EVENT.VISIT_CONFIRMED,
			title: "Visita confirmada",
			body: "Tu visita fue confirmada.",
			channels: [NOTIFICATION_CHANNEL.IN_APP, NOTIFICATION_CHANNEL.EMAIL],
		});

		expect(notification.state).toBe(NOTIFICATION_STATE.QUEUED);
		await expect(notification.validate()).resolves.toBeUndefined();
	});

	it("rejects invalid events and notifications without channels", async () => {
		const invalidEvent = new NotificationModel({
			userId: new Types.ObjectId(),
			event: "UNKNOWN",
			title: "Aviso",
			body: "Contenido",
			channels: [NOTIFICATION_CHANNEL.IN_APP],
		});
		await expect(invalidEvent.validate()).rejects.toBeDefined();

		const noChannels = new NotificationModel({
			userId: new Types.ObjectId(),
			event: NOTIFICATION_EVENT.PAYMENT_PENDING,
			title: "Pago pendiente",
			body: "Revisá tu pago.",
			channels: [],
		});
		await expect(noChannels.validate()).rejects.toBeDefined();
	});
});
