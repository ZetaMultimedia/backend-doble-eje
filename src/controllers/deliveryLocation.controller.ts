import { Request, Response } from "express";
import { deliveryLocationService } from "../services/deliveryLocation.service.js";

export const deliveryLocationControllers = {
	get: async (req: Request, res: Response) => {
		const location = await deliveryLocationService.findForUser(req.user!.id);
		return res.status(200).json({ location });
	},
	upsert: async (req: Request, res: Response) => {
		const data = {
			address: req.body.address,
			postalCode: req.body.postalCode,
			city: req.body.city,
			province: req.body.province,
			availableForShipping: req.body.availableForShipping,
			reference: req.body.reference,
			longitude: req.body.longitude,
			latitude: req.body.latitude,
		} as {
			address?: string;
			postalCode?: string;
			city?: string;
			province?: string;
			availableForShipping?: boolean;
			reference?: string;
			longitude: number;
			latitude: number;
		};
		const location = await deliveryLocationService.upsertForUser(req.user!.id, data);
		return res.status(200).json({ location });
	},
};
