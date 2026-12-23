import { body, param, query } from "express-validator";
import { USER_ROLE } from "../models/user.model.js";
import { MAX_LIMIT } from "../useCases/user.useCases.js";

const roles = Object.values(USER_ROLE);
const assignableRoles = roles.filter((role) => role !== USER_ROLE.MASTER_ADMIN);

export const listUsersValidation = [
	query("page")
		.optional()
		.isInt({ min: 1 })
		.withMessage("page debe ser un entero mayor o igual a 1")
		.toInt(),
	query("limit")
		.optional()
		.isInt({ min: 1, max: MAX_LIMIT })
		.withMessage(`limit debe ser un entero entre 1 y ${MAX_LIMIT}`)
		.toInt(),
	query("search")
		.optional()
		.isString()
		.withMessage("search debe ser texto")
		.trim()
		.isLength({ max: 100 })
		.withMessage("search es demasiado largo"),
	query("role")
		.optional()
		.isIn(roles)
		.withMessage(`role debe ser uno de: ${roles.join(", ")}`),
	query("active")
		.optional()
		.isBoolean()
		.withMessage("active debe ser booleano")
		.toBoolean(),
];

export const userIdParamValidation = [
	param("id").isMongoId().withMessage("El id de usuario no es válido"),
];

export const createUserValidation = [
	body("firstName")
		.isString()
		.withMessage("firstName es requerido")
		.trim()
		.notEmpty()
		.withMessage("firstName no puede estar vacío")
		.isLength({ max: 100 })
		.withMessage("firstName es demasiado largo"),
	body("lastName")
		.isString()
		.withMessage("lastName es requerido")
		.trim()
		.notEmpty()
		.withMessage("lastName no puede estar vacío")
		.isLength({ max: 100 })
		.withMessage("lastName es demasiado largo"),
	body("email")
		.isEmail()
		.withMessage("email debe ser un correo válido")
		.normalizeEmail(),
	body("password")
		.isString()
		.withMessage("password es requerido")
		.isLength({ min: 8, max: 128 })
		.withMessage("password debe tener entre 8 y 128 caracteres"),
	body("role")
		.optional()
		.isIn(assignableRoles)
		.withMessage(`role debe ser uno de: ${assignableRoles.join(", ")}`),
	body("isActive")
		.optional()
		.isBoolean()
		.withMessage("isActive debe ser booleano")
		.toBoolean(),
];

export const updateUserValidation = [
	param("id").isMongoId().withMessage("El id de usuario no es válido"),
	body("passwordHash")
		.not()
		.exists()
		.withMessage("passwordHash no puede ser modificado"),
	body("firstName")
		.optional()
		.isString()
		.withMessage("firstName debe ser texto")
		.trim()
		.notEmpty()
		.withMessage("firstName no puede estar vacío")
		.isLength({ max: 100 })
		.withMessage("firstName es demasiado largo"),
	body("lastName")
		.optional()
		.isString()
		.withMessage("lastName debe ser texto")
		.trim()
		.notEmpty()
		.withMessage("lastName no puede estar vacío")
		.isLength({ max: 100 })
		.withMessage("lastName es demasiado largo"),
	body("email")
		.optional()
		.isEmail()
		.withMessage("email debe ser un correo válido")
		.normalizeEmail(),
	body("password")
		.optional()
		.isString()
		.withMessage("password debe ser texto")
		.isLength({ min: 8, max: 128 })
		.withMessage("password debe tener entre 8 y 128 caracteres"),
	body("role")
		.optional()
		.isIn(assignableRoles)
		.withMessage(`role debe ser uno de: ${assignableRoles.join(", ")}`),
	body("isActive")
		.optional()
		.isBoolean()
		.withMessage("isActive debe ser booleano")
		.toBoolean(),
	body().custom((_, { req }) => {
		const allowed = [
			"firstName",
			"lastName",
			"email",
			"password",
			"role",
			"isActive",
		];
		const hasAtLeastOne = allowed.some(
			(field) => req.body[field] !== undefined,
		);
		if (!hasAtLeastOne) {
			throw new Error("Debe enviar al menos un campo para actualizar");
		}
		return true;
	}),
];

export const hardDeleteUserValidation = [
	param("id").isMongoId().withMessage("El id de usuario no es válido"),
	body("password")
		.isString()
		.isLength({ min: 1, max: 128 })
		.withMessage("password es requerido"),
	body().custom((_, { req }) => {
		if (Object.keys(req.body).some((key) => key !== "password")) {
			throw new Error("Solo se admite password");
		}
		return true;
	}),
];
