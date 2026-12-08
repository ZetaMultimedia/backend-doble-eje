import { NextFunction, Request, Response } from "express";
import { userUseCases } from "../useCases/user.useCases.js";

export const userControllers = {
	list: async (req: Request, res: Response, next: NextFunction) => {
		try {
			const result = await userUseCases.list({
				page: req.query.page,
				limit: req.query.limit,
			});
			return res.status(200).json(result);
		} catch (error) {
			return next(error);
		}
	},
};
