import { body, matchedData, param, query } from "express-validator";
import { NextFunction, Request, Response } from "express";
import { CURRENCY } from "../models/product.model.js";

const productIdParam = [
	param("id").isMongoId().withMessage("Id de producto inválido"),
];

const hardDeleteBody = [
	body("password")
		.isString()
		.isLength({ min: 8, max: 72 })
		.withMessage("La contraseña debe tener entre 8 y 72 caracteres"),
];

// Only honored for Admin and Master Admin (see the controller); for anyone
// else the catalog keeps showing active products only.
const includeInactiveQuery = query("includeInactive")
	.optional()
	.isBoolean()
	.withMessage("includeInactive debe ser true o false")
	.toBoolean();
const inactiveOnlyQuery = query("inactiveOnly")
	.optional()
	.isBoolean()
	.withMessage("inactiveOnly debe ser true o false")
	.toBoolean();

const listProductsQuery = [
	query("page")
		.optional()
		.isInt({ min: 1 })
		.withMessage("page debe ser un entero mayor a 0")
		.toInt(),
	query("limit")
		.optional()
		.isInt({ min: 1, max: 50 })
		.withMessage("limit debe estar entre 1 y 50")
		.toInt(),
	query("category").optional().isMongoId().withMessage("Categoría inválida"),
	query("search")
		.optional()
		.isString()
		.trim()
		.isLength({ max: 100 })
		.withMessage("La búsqueda no puede superar los 100 caracteres"),
	query("sort")
		.optional()
		.isIn(["newest", "price_asc", "price_desc", "name"])
		.withMessage("sort debe ser newest, price_asc, price_desc o name"),
	query("subcategory").optional().isMongoId().withMessage("Sub-categoría inválida"),
	includeInactiveQuery,
	inactiveOnlyQuery,
];

const compatibleQuery = [
	query("kit_id").optional().isMongoId().withMessage("Id de kit inválido"),
	query("page").optional().isInt({ min: 1 }).withMessage("page debe ser un entero mayor a 0").toInt(),
	query("limit")
		.optional()
		.isInt({ min: 1, max: 50 })
		.withMessage("limit debe estar entre 1 y 50")
	.toInt(),
];

const topSellingQuery = [
	query("limit")
		.optional()
		.isInt({ min: 1, max: 20 })
		.withMessage("limit debe estar entre 1 y 20")
		.toInt(),
];

// The same rules for create (required) and update (optional).
function productFields(optional: boolean) {
	const field = (name: string) =>
		optional ? body(name).optional() : body(name);
	return [
		field("name")
			.isString()
			.trim()
			.isLength({ min: 2, max: 120 })
			.withMessage("El nombre debe tener entre 2 y 120 caracteres"),
		field("description")
			.isString()
			.trim()
			.isLength({ min: 5, max: 255 })
			.withMessage("La descripción debe tener entre 5 y 255 caracteres"),
		field("price")
			.isFloat({ min: 0 })
			.withMessage("El precio debe ser un número mayor o igual a 0")
			.toFloat(),
		field("stock")
			.isInt({ min: 0 })
			.withMessage("El stock debe ser un entero mayor o igual a 0")
			.toInt(),
		field("category_id").isMongoId().withMessage("Categoría inválida"),
		// null removes the subcategory.
		body("subcategory_id")
			.optional({ values: "null" })
			.isMongoId()
			.withMessage("Sub-categoría inválida"),
		body("currency")
			.optional()
			.isIn(Object.values(CURRENCY))
			.withMessage(`La moneda debe ser ${Object.values(CURRENCY).join(" o ")}`),
		body("active")
			.optional()
			.isBoolean()
			.withMessage("active debe ser true o false")
			.toBoolean(),
		body("featured")
			.optional()
			.isBoolean()
			.withMessage("featured debe ser true o false")
			.toBoolean(),
		body("hidden")
			.optional()
			.isBoolean()
			.withMessage("hidden debe ser true o false")
			.toBoolean(),
		body("images")
			.optional()
			.isArray({ max: 10 })
			.withMessage("images debe ser una lista (máximo 10)"),
		body("images.*.url")
			.isURL({ protocols: ["https"], require_protocol: true })
			.withMessage("Cada imagen necesita una url https"),
		body("images.*.public_id")
			.isString()
			.trim()
			.notEmpty()
			.withMessage("Cada imagen necesita un public_id"),
	];
}

const createProductBody = productFields(false);
const updateProductBody = productFields(true);

// Keeps only the fields declared in the validators, so the client cannot set
// createdBy_id, _id, timestamps or any other field.
function keepValidatedBody(req: Request, res: Response, next: NextFunction) {
	// matchedData leaves out optional fields sent as null; subcategory_id: null
	// is a real change (it removes the subcategory), so it is kept.
	const removesSubcategory = req.body?.subcategory_id === null;
	req.body = matchedData(req, { locations: ["body"], includeOptionals: false });
	if (removesSubcategory) req.body.subcategory_id = null;
	if (req.method === "PATCH" && Object.keys(req.body).length === 0) {
		return res.status(400).json({ message: "No hay campos para actualizar" });
	}
	next();
}

export {
	compatibleQuery,
	createProductBody,
	hardDeleteBody,
	includeInactiveQuery,
	keepValidatedBody,
	listProductsQuery,
	productIdParam,
	topSellingQuery,
	updateProductBody,
};
