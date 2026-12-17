import { Request, Response } from "express";
import { kitUseCases } from "../useCases/kit.useCases.js";

export const kitControllers = {
	validate: async (req: Request, res: Response) => {
		try {
			const result = await kitUseCases.validate(req.body);
			return res.status(result.valid ? 200 : 400).json(result);
		} catch (error) {
			console.error("Error al validar kit", error);
			return res.status(500).json({
				valid: false,
				errors: [{ code: "INTERNAL-ERROR", message: "Error interno al validar el kit" }],
			});
		}
	},
};
