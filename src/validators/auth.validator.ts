import { NextFunction, Request, Response } from "express";
import { body, validationResult } from "express-validator";

const registerValidator = [
	body("name")
		.isString()
		.trim()
		.notEmpty()
		.withMessage("El nombre es obligatorio")
		.isLength({ max: 50 })
		.withMessage("El nombre no puede superar los 50 caracteres"),
	body("lastname")
		.isString()
		.trim()
		.notEmpty()
		.withMessage("El apellido es obligatorio")
		.isLength({ max: 50 })
		.withMessage("El apellido no puede superar los 50 caracteres"),
	body("email").isString().trim().isEmail().withMessage("Email inválido"),
	// bcrypt only uses the first 72 bytes of a password.
	body("password")
		.isString()
		.isLength({ min: 8, max: 72 })
		.withMessage("La contraseña debe tener entre 8 y 72 caracteres"),
];

const loginValidator = [
	body("email").isString().trim().isEmail().withMessage("Email inválido"),
	body("password")
		.isString()
		.notEmpty()
		.withMessage("La contraseña es obligatoria"),
];

function handleValidation(req: Request, res: Response, next: NextFunction) {
	const result = validationResult(req);
	if (!result.isEmpty()) {
		return res.status(400).json({
			message: "Datos inválidos",
			errors: result
				.array()
				.map((error) => ({
					field: error.type === "field" ? error.path : undefined,
					message: error.msg,
				})),
		});
	}
	next();
}

export { handleValidation, loginValidator, registerValidator };
