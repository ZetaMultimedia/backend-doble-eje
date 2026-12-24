import { notificationDispatcher } from "./notificationDispatcher.service.js";
import { notificationReminderService } from "./notificationReminder.service.js";
import { runPendingDeletionMaintenance } from "./pendingDeletionMaintenance.service.js";
import { runProductImageMaintenance } from "./productImageMaintenance.service.js";

const DEFAULT_INTERVAL_MS = 60_000;

function intervalMs() {
	const configured = Number(process.env.NOTIFICATION_SCHEDULER_INTERVAL_MS);
	return Number.isInteger(configured) && configured >= 1_000 ? configured : DEFAULT_INTERVAL_MS;
}

export function startNotificationScheduler() {
	let running = false;
	let runId = 0;
	const run = async () => {
		if (running) {
			console.info("[notification-scheduler] skipped overlapping run");
			return;
		}
		running = true;
		const currentRunId = ++runId;
		const startedAt = Date.now();
		console.info(`[notification-scheduler] started run=${currentRunId}`);
		try {
			const generated = await notificationReminderService.generate();
			const dispatched = await notificationDispatcher.dispatchDue();
			let maintenance: { scanned: number; deleted: number; retained: number } | undefined;
			if (process.env.PENDING_DELETION_MAINTENANCE_ENABLED === "true") {
				maintenance = await runPendingDeletionMaintenance();
			}
			let productImageMaintenance;
			if (process.env.PRODUCT_IMAGE_MAINTENANCE_ENABLED === "true") {
				productImageMaintenance = await runProductImageMaintenance();
			}
			console.info("[notification-scheduler] completed", {
				runId: currentRunId,
				generated,
				dispatched,
				maintenance,
				productImageMaintenance,
				durationMs: Date.now() - startedAt,
			});
		} catch (error) {
			console.error("[notification-scheduler] failed", {
				runId: currentRunId,
				durationMs: Date.now() - startedAt,
				error: error instanceof Error ? error.message : "unknown error",
			});
		} finally {
			running = false;
		}
	};

	void run();
	const timer = setInterval(() => void run(), intervalMs());
	timer.unref();
	return () => clearInterval(timer);
}
