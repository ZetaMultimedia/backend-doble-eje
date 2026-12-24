import { BUENOS_AIRES_TIMEZONE, type BusinessHoursConfig } from "./businessHours.service.js";
import { BusinessHoursModel, toConfig, type BusinessHoursDay, type BusinessHoursSettings } from "../models/businessHours.model.js";

const DEFAULT_WEEKLY: BusinessHoursDay[] = [
	{ day: 1, windows: [{ start: "09:00", end: "18:00" }] },
	{ day: 2, windows: [{ start: "09:00", end: "18:00" }] },
	{ day: 3, windows: [{ start: "09:00", end: "18:00" }] },
	{ day: 4, windows: [{ start: "09:00", end: "18:00" }] },
	{ day: 5, windows: [{ start: "09:00", end: "18:00" }] },
	{ day: 6, windows: [{ start: "09:00", end: "13:00" }] },
];

const DEFAULT_CONFIG: BusinessHoursConfig = {
	timezone: BUENOS_AIRES_TIMEZONE,
	weekly: Object.fromEntries(DEFAULT_WEEKLY.map(({ day, windows }) => [day, windows])),
	holidays: [],
};

function toResponse(settings: BusinessHoursSettings | null) {
	if (!settings) {
		return {
			timezone: DEFAULT_CONFIG.timezone,
			weekly: DEFAULT_WEEKLY,
			holidays: DEFAULT_CONFIG.holidays,
		};
	}
	return {
		timezone: settings.timezone,
		weekly: settings.weekly,
		holidays: settings.holidays,
		updatedAt: settings.updatedAt,
	};
}

export const businessHoursSettingsService = {
	defaultConfig: () => DEFAULT_CONFIG,

	get: async () => {
		if (BusinessHoursModel.db.readyState !== 1) return toResponse(null);
		return toResponse(await BusinessHoursModel.findOne({ key: "default" }).lean());
	},

	getConfig: async () => {
		if (BusinessHoursModel.db.readyState !== 1) return DEFAULT_CONFIG;
		const settings = await BusinessHoursModel.findOne({ key: "default" }).lean();
		if (!settings) return DEFAULT_CONFIG;
		return toConfig(settings as BusinessHoursSettings);
	},

	update: async (input: { weekly: BusinessHoursDay[]; holidays: string[] }, updatedBy: string) => {
		const settings = await BusinessHoursModel.findOneAndUpdate(
			{ key: "default" },
			{
				$set: {
					timezone: BUENOS_AIRES_TIMEZONE,
					weekly: input.weekly,
					holidays: input.holidays,
					updatedBy,
				},
				$setOnInsert: { key: "default" },
			},
			{ returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true },
		).lean();
		return toResponse(settings as BusinessHoursSettings);
	},
};

export { DEFAULT_WEEKLY };
