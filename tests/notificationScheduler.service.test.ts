import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	dispatchDue: vi.fn(),
	generate: vi.fn(),
}));

vi.mock("../src/services/notificationDispatcher.service.js", () => ({
	notificationDispatcher: { dispatchDue: mocks.dispatchDue },
}));
vi.mock("../src/services/notificationReminder.service.js", () => ({
	notificationReminderService: { generate: mocks.generate },
}));

const { startNotificationScheduler } = await import("../src/services/notificationScheduler.service.js");

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	mocks.dispatchDue.mockResolvedValue(0);
	mocks.generate.mockResolvedValue(0);
	delete process.env.NOTIFICATION_SCHEDULER_INTERVAL_MS;
});

describe("notification scheduler", () => {
	it("runs immediately and on the configured interval", async () => {
		process.env.NOTIFICATION_SCHEDULER_INTERVAL_MS = "1000";
		const stop = startNotificationScheduler();
		await vi.waitFor(() => expect(mocks.dispatchDue).toHaveBeenCalledTimes(1));

		await vi.advanceTimersByTimeAsync(1000);
		expect(mocks.dispatchDue).toHaveBeenCalledTimes(2);
		stop();
	});

	it("does not overlap an in-flight dispatch", async () => {
		let resolve: (() => void) | undefined;
		mocks.dispatchDue.mockImplementation(
			() => new Promise<number>((done) => {
				resolve = () => done(0);
			}),
		);
		const stop = startNotificationScheduler();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(mocks.dispatchDue).toHaveBeenCalledTimes(1);
		resolve?.();
		stop();
	});
});
