import { NextFunction, Request, Response } from "express";
import { userUseCases } from "../useCases/user.useCases.js";
import { authUseCases } from "../useCases/auth.useCases.js";

export const userControllers = {
	list: async (req: Request, res: Response, next: NextFunction) => {
		try {
			const result = await userUseCases.list({
				page: req.query.page,
				limit: req.query.limit,
				search: req.query.search,
				role: req.query.role,
				active: req.query.active,
			});
			return res.status(200).json(result);
		} catch (error) {
			return next(error);
		}
	},

	resetPassword: async (req: Request, res: Response, next: NextFunction) => {
		try {
			await userUseCases.forcePasswordChange(req.params.id as string, req.user!.id);
			return res.status(200).json({ message: "El usuario deberá crear una nueva contraseña al iniciar sesión." });
		} catch (error) {
			return next(error);
		}
	},

	getById: async (req: Request, res: Response, next: NextFunction) => {
		try {
			const user = await userUseCases.getById(req.params.id as string);
			return res.status(200).json(user);
		} catch (error) {
			return next(error);
		}
	},

	create: async (req: Request, res: Response, next: NextFunction) => {
		try {
			const user = await userUseCases.create({
				firstName: req.body.firstName,
				lastName: req.body.lastName,
				email: req.body.email,
				password: req.body.password,
				role: req.body.role,
				isActive: req.body.isActive,
			});
			return res.status(201).json(user);
		} catch (error) {
			return next(error);
		}
	},

	update: async (req: Request, res: Response, next: NextFunction) => {
		try {
			const user = await userUseCases.updateById(
				req.params.id as string,
				{
					firstName: req.body.firstName,
					lastName: req.body.lastName,
					email: req.body.email,
					password: req.body.password,
					role: req.body.role,
					isActive: req.body.isActive,
				},
				req.user!.id,
			);
			return res.status(200).json(user);
		} catch (error) {
			return next(error);
		}
	},

	remove: async (req: Request, res: Response, next: NextFunction) => {
		try {
			await userUseCases.deleteById(req.params.id as string, req.user!.id);
			return res.status(200).json({ message: "Usuario desactivado correctamente" });
		} catch (error) {
			return next(error);
		}
	},

	permanentRemove: async (req: Request, res: Response, next: NextFunction) => {
		try {
			await authUseCases.verifyCurrentPassword(req.user!.id, req.body.password);
			await userUseCases.permanentlyDelete(req.params.id as string, req.user!.id);
			return res.status(204).send();
		} catch (error) {
			return next(error);
		}
	},
};
