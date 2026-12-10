import { NextFunction, Request, Response } from "express";
import { productImageUseCases } from "../useCases/productImage.useCases.js";

export const productImageControllers = {
	add: async (req: Request, res: Response, next: NextFunction) => {
		try {
			const files = req.files as Express.Multer.File[];
			const product = await productImageUseCases.add(req.params.id as string, files);
			return res.status(201).json(product);
		} catch (error) {
			next(error);
		}
	},
	replace: async (req: Request, res: Response, next: NextFunction) => {
		try {
			const product = await productImageUseCases.replace(
				req.params.id as string,
				req.query.public_id as string,
				req.file!,
			);
			return res.status(200).json(product);
		} catch (error) {
			next(error);
		}
	},
	remove: async (req: Request, res: Response, next: NextFunction) => {
		try {
			const product = await productImageUseCases.remove(
				req.params.id as string,
				req.query.public_id as string,
			);
			return res.status(200).json(product);
		} catch (error) {
			next(error);
		}
	},
};