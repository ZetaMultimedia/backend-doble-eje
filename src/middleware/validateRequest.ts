import { NextFunction, Request, Response } from "express";
import { validationResult } from "express-validator";

export function validateRequest(
	req: Request,
	res: Response,
	next: NextFunction,
) {
	const errors = validationResult(req);
	if (!errors.isEmpty()) {
		return res.status(400).json({
			message: "Parámetros incorrectos",
			errors: errors.array().map((error) => ({
				field: "path" in error ? error.path : "unknown",
				message: error.msg,
			})),
		});
	}
	next();
}
