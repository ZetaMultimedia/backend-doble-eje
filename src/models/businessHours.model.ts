import { model, Schema } from "mongoose";
import { BUENOS_AIRES_TIMEZONE, type BusinessHoursConfig, type BusinessHoursWindow } from "../services/businessHours.service.js";

type BusinessHoursDay = {
	day: 0 | 1 | 2 | 3 | 4 | 5 | 6;
	windows: BusinessHoursWindow[];
};

type BusinessHoursSettings = {
	key: "default";
	timezone: string;
	weekly: BusinessHoursDay[];
	holidays: string[];
	updatedBy?: string;
	createdAt: Date;
	updatedAt: Date;
};

const windowSchema = new Schema<BusinessHoursWindow>(
	{
		start: { type: String, required: true },
		end: { type: String, required: true },
	},
	{ _id: false },
);

const businessHoursSchema = new Schema<BusinessHoursSettings>(
	{
		key: { type: String, enum: ["default"], unique: true, default: "default" },
		timezone: { type: String, required: true, default: BUENOS_AIRES_TIMEZONE },
		weekly: {
			type: [
				{
					day: { type: Number, min: 0, max: 6, required: true },
					windows: { type: [windowSchema], required: true, default: [] },
				},
			],
			required: true,
			default: [],
		},
		holidays: { type: [String], default: [] },
		updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
	},
	{ timestamps: true },
);

function toConfig(settings: BusinessHoursSettings): BusinessHoursConfig {
	return {
		timezone: settings.timezone,
		weekly: Object.fromEntries(settings.weekly.map(({ day, windows }) => [day, windows])),
		holidays: settings.holidays,
	};
}

const BusinessHoursModel = model<BusinessHoursSettings>(
	"BusinessHoursSettings",
	businessHoursSchema,
	"BusinessHoursSettings",
);

export type { BusinessHoursDay, BusinessHoursSettings };
export { BusinessHoursModel, toConfig };
