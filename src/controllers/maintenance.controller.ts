import { NextFunction, Request, Response } from "express";
import { buildStaleDataReport } from "../services/staleDataReport.service.js";

export const maintenanceControllers = {
	staleData: async (_req: Request, res: Response, next: NextFunction) => {
		try {
			return res.status(200).json(await buildStaleDataReport());
		} catch (error) {
			return next(error);
		}
	},
};
