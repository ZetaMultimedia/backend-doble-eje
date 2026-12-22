import { notificationDispatcher } from "./notificationDispatcher.service.js";
import { notificationReminderService } from "./notificationReminder.service.js";

const DEFAULT_INTERVAL_MS = 60_000;

function intervalMs() {
	const configured = Number(process.env.NOTIFICATION_SCHEDULER_INTERVAL_MS);
	return Number.isInteger(configured) && configured >= 1_000 ? configured : DEFAULT_INTERVAL_MS;
}

export function startNotificationScheduler() {
	let running = false;
	const run = async () => {
		if (running) return;
		running = true;
		try {
			await notificationReminderService.generate();
			await notificationDispatcher.dispatchDue();
		} catch (error) {
			console.error("Error al procesar notificaciones programadas", error);
		} finally {
			running = false;
		}
	};

	void run();
	const timer = setInterval(() => void run(), intervalMs());
	timer.unref();
	return () => clearInterval(timer);
}
