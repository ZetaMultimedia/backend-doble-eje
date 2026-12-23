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
	body("rememberMe")
		.optional()
		.isBoolean({ strict: true })
		.withMessage("rememberMe debe ser booleano"),
];

const emailTokenFieldsValidator = [
	body("token")
		.isString()
		.trim()
		.isHexadecimal()
		.isLength({ min: 64, max: 64 })
		.withMessage("Token inválido"),
];

const emailTokenValidator = [
	...emailTokenFieldsValidator,
	body().custom((value) => {
		return (
			value &&
			typeof value === "object" &&
			Object.keys(value).every((key) => key === "token")
		);
	}).withMessage("Solo se admite el token"),
];

const passwordResetRequestValidator = [
	body("email").isString().trim().isEmail().withMessage("Email inválido"),
	body().custom((value) => {
		return (
			value &&
			typeof value === "object" &&
			Object.keys(value).every((key) => key === "email")
		);
	}).withMessage("Solo se admite el email"),
];

const passwordResetConfirmValidator = [
	...emailTokenFieldsValidator,
	body("password")
		.isString()
		.isLength({ min: 8, max: 72 })
		.withMessage("La contraseña debe tener entre 8 y 72 caracteres"),
	body().custom((value) => {
		return (
			value &&
			typeof value === "object" &&
			Object.keys(value).every((key) => ["token", "password"].includes(key))
		);
	}).withMessage("Solo se admiten token y contraseña"),
];

const profileUpdateValidator = [
	body("firstName").optional().isString().trim().notEmpty().isLength({ max: 100 }),
	body("lastName").optional().isString().trim().notEmpty().isLength({ max: 100 }),
	body("email").optional().isString().trim().isEmail().normalizeEmail(),
	body("username")
		.optional()
		.isString()
		.trim()
		.matches(/^[a-zA-Z0-9._-]{3,40}$/)
		.withMessage("El nombre de usuario debe tener entre 3 y 40 caracteres"),
	body("password").optional().isString().isLength({ min: 8, max: 72 }),
	body("passwordHash").not().exists().withMessage("passwordHash no puede ser modificado"),
	body().custom((value) => {
		const allowed = ["firstName", "lastName", "username", "email", "password"];
		return value && Object.keys(value).every((key) => allowed.includes(key)) &&
			allowed.some((key) => value[key] !== undefined);
	}).withMessage("Debe enviar al menos un campo válido para actualizar"),
];

const accountDeletionRequestValidator = [
	body().custom((value) => value && Object.keys(value).length === 0)
		.withMessage("La solicitud no admite campos"),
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

export {
	emailTokenValidator,
	handleValidation,
	loginValidator,
	passwordResetConfirmValidator,
	passwordResetRequestValidator,
	registerValidator,
	profileUpdateValidator,
	accountDeletionRequestValidator,
};
