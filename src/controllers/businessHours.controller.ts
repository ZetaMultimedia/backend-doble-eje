import type { Request, Response } from "express";
import { matchedData } from "express-validator";
import { businessHoursSettingsService } from "../services/businessHoursSettings.service.js";

export const businessHoursController = {
	get: async (_req: Request, res: Response) => {
		const settings = await businessHoursSettingsService.get();
		return res.status(200).json(settings);
	},

	update: async (req: Request, res: Response) => {
		const data = matchedData(req, { locations: ["body"] }) as {
			weekly: Array<{ day: 0 | 1 | 2 | 3 | 4 | 5 | 6; windows: Array<{ start: string; end: string }> }>;
			holidays: string[];
		};
		const settings = await businessHoursSettingsService.update(data, req.user!.id);
		return res.status(200).json(settings);
	},
};
