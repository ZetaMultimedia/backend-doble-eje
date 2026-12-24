import { describe, expect, it } from "vitest";
import {
	addBusinessHours,
	isBusinessDay,
	validateScheduledDate,
	type BusinessHoursConfig,
} from "../src/services/businessHours.service.js";

const config: BusinessHoursConfig = {
	timezone: "America/Argentina/Buenos_Aires",
	weekly: {
		1: [{ start: "09:00", end: "18:00" }],
		2: [{ start: "09:00", end: "18:00" }],
		3: [{ start: "09:00", end: "18:00" }],
		4: [{ start: "09:00", end: "18:00" }],
		5: [{ start: "09:00", end: "18:00" }],
		6: [{ start: "09:00", end: "13:00" }],
	},
	holidays: ["2026-12-25"],
};

describe("business hours scheduling policy", () => {
	it("adds business hours across the end of a workday and skips Sunday", () => {
		const start = new Date("2026-12-24T20:00:00.000Z"); // 17:00 Buenos Aires

		expect(addBusinessHours(start, 2, config).toISOString()).toBe("2026-12-26T13:00:00.000Z");
	});

	it("skips configured holidays", () => {
		const start = new Date("2026-12-24T20:00:00.000Z"); // 17:00 Buenos Aires

		expect(addBusinessHours(start, 6, config).toISOString()).toBe("2026-12-28T13:00:00.000Z");
	});

	it("rejects dates before the 48-business-hour minimum", () => {
		const now = new Date("2026-12-21T13:00:00.000Z"); // Monday 10:00
		const tooSoon = new Date("2026-12-23T13:00:00.000Z"); // Wednesday 10:00

		expect(validateScheduledDate(tooSoon, now, config)).toEqual({
			ok: false,
			code: "MINIMUM_BUSINESS_HOURS",
		});
	});

	it("rejects dates beyond the 30-day calendar window", () => {
		const now = new Date("2026-12-21T13:00:00.000Z");
		const tooLate = new Date("2027-01-21T13:00:00.000Z");

		expect(validateScheduledDate(tooLate, now, config)).toEqual({
			ok: false,
			code: "MAXIMUM_DAYS",
		});
	});

	it("accepts a date meeting both bounds", () => {
		const now = new Date("2026-12-21T13:00:00.000Z");
		const valid = new Date("2026-12-29T13:00:00.000Z");

		expect(validateScheduledDate(valid, now, config)).toEqual({ ok: true });
	});

	it("rejects Sundays and configured holidays", () => {
		const now = new Date("2026-12-21T13:00:00.000Z");

		expect(isBusinessDay(new Date("2026-12-25T13:00:00.000Z"), config)).toBe(false);
		expect(validateScheduledDate(new Date("2027-01-03T13:00:00.000Z"), now, config)).toEqual({
			ok: false,
			code: "NON_WORKING_DAY",
		});
	});
});
