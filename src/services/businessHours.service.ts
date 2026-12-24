export const BUENOS_AIRES_TIMEZONE = "America/Argentina/Buenos_Aires";
const MS_PER_HOUR = 60 * 60 * 1000;

export type BusinessHoursWindow = {
	start: string;
	end: string;
};

export type BusinessHoursConfig = {
	timezone: string;
	weekly: Partial<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, BusinessHoursWindow[]>>;
	holidays: string[];
};

type LocalParts = {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
};

type DateValidationResult =
	| { ok: true }
	| {
			ok: false;
			code: "INVALID_DATE" | "MINIMUM_BUSINESS_HOURS" | "MAXIMUM_DAYS" | "NON_WORKING_DAY";
	  };

const localPartsFormatter = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timezone: string) {
	let formatter = localPartsFormatter.get(timezone);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat("en-CA", {
			timeZone: timezone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
			hourCycle: "h23",
		});
		localPartsFormatter.set(timezone, formatter);
	}
	return formatter;
}

function getLocalParts(date: Date, timezone: string): LocalParts {
	const values = Object.fromEntries(
		getFormatter(timezone)
			.formatToParts(date)
			.filter(({ type }) => type !== "literal")
			.map(({ type, value }) => [type, Number(value)]),
	) as Record<string, number>;

	return {
		year: values.year!,
		month: values.month!,
		day: values.day!,
		hour: values.hour!,
		minute: values.minute!,
		second: values.second!,
	};
}

function dateKey(parts: Pick<LocalParts, "year" | "month" | "day">) {
	return `${parts.year.toString().padStart(4, "0")}-${parts.month
		.toString()
		.padStart(2, "0")}-${parts.day.toString().padStart(2, "0")}`;
}

function parseClock(value: string) {
	const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
	if (!match) throw new Error(`Invalid business-hour value: ${value}`);
	return Number(match[1]) * 60 + Number(match[2]);
}

function zonedLocalToUtc(date: string, time: string, timezone: string) {
	const [year, month, day] = date.split("-").map(Number) as [number, number, number];
	const minutes = parseClock(time);
	const hour = Math.floor(minutes / 60);
	const minute = minutes % 60;
	const guess = Date.UTC(year, month - 1, day, hour, minute);
	const local = getLocalParts(new Date(guess), timezone);
	const formattedAsUtc = Date.UTC(
		local.year,
		local.month - 1,
		local.day,
		local.hour,
		local.minute,
		local.second,
	);
	return new Date(guess - (formattedAsUtc - guess));
}

function addLocalDays(date: string, days: number) {
	const [year, month, day] = date.split("-").map(Number) as [number, number, number];
	const next = new Date(Date.UTC(year, month - 1, day + days));
	return dateKey({
		year: next.getUTCFullYear(),
		month: next.getUTCMonth() + 1,
		day: next.getUTCDate(),
	});
}

function getWeekday(date: string) {
	const [year, month, day] = date.split("-").map(Number) as [number, number, number];
	return new Date(Date.UTC(year, month - 1, day)).getUTCDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

function getWindows(config: BusinessHoursConfig, date: string) {
	if (config.holidays.includes(date)) return [];
	return config.weekly[getWeekday(date)] ?? [];
}

export function isBusinessDay(date: Date, config: BusinessHoursConfig) {
	const localDate = dateKey(getLocalParts(date, config.timezone));
	return getWindows(config, localDate).length > 0;
}

export function addBusinessHours(start: Date, hours: number, config: BusinessHoursConfig) {
	if (!Number.isFinite(hours) || hours < 0) throw new Error("Business hours must be non-negative");
	if (hours === 0) return new Date(start);

	let cursor = new Date(start);
	let remaining = hours * MS_PER_HOUR;

	for (let dayOffset = 0; dayOffset <= 366; dayOffset += 1) {
		const localDate = dateKey(getLocalParts(cursor, config.timezone));
		for (const window of getWindows(config, localDate)) {
			const windowStart = zonedLocalToUtc(localDate, window.start, config.timezone);
			const windowEnd = zonedLocalToUtc(localDate, window.end, config.timezone);
			if (windowEnd <= windowStart) continue;

			const availableFrom = new Date(Math.max(cursor.getTime(), windowStart.getTime()));
			if (availableFrom >= windowEnd) continue;

			const available = windowEnd.getTime() - availableFrom.getTime();
			if (remaining <= available) return new Date(availableFrom.getTime() + remaining);
			remaining -= available;
			cursor = windowEnd;
		}

		cursor = zonedLocalToUtc(addLocalDays(localDate, 1), "00:00", config.timezone);
	}

	throw new Error("Business-hour calculation exceeded the supported scheduling window");
}

export function validateScheduledDate(
	scheduledAt: Date,
	now: Date,
	config: BusinessHoursConfig,
): DateValidationResult {
	if (Number.isNaN(scheduledAt.getTime()) || Number.isNaN(now.getTime())) {
		return { ok: false, code: "INVALID_DATE" };
	}

	const minimum = addBusinessHours(now, 48, config);
	const maximum = new Date(now.getTime() + 30 * 24 * MS_PER_HOUR);
	if (scheduledAt < minimum) return { ok: false, code: "MINIMUM_BUSINESS_HOURS" };
	if (scheduledAt > maximum) return { ok: false, code: "MAXIMUM_DAYS" };
	if (!isBusinessDay(scheduledAt, config)) return { ok: false, code: "NON_WORKING_DAY" };
	return { ok: true };
}
