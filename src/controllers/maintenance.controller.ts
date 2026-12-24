import { NextFunction, Request, Response } from "express";
import { buildStaleDataReport } from "../services/staleDataReport.service.js";
import {
	getProductImageMaintenanceStatus,
	runProductImageMaintenance,
} from "../services/productImageMaintenance.service.js";

export const maintenanceControllers = {
	staleData: async (_req: Request, res: Response, next: NextFunction) => {
		try {
			return res.status(200).json(await buildStaleDataReport());
		} catch (error) {
			return next(error);
		}
	},
	productImageOrphans: async (_req: Request, res: Response, next: NextFunction) => {
		try {
			return res.status(200).json(await runProductImageMaintenance(new Date(), { deleteEnabled: false }));
		} catch (error) {
			return next(error);
		}
	},
	productImageStatus: async (_req: Request, res: Response, next: NextFunction) => {
		try {
			return res.status(200).json(await getProductImageMaintenanceStatus());
		} catch (error) {
			return next(error);
		}
	},
};
