import { isValidObjectId } from "mongoose";
import { body, param, query } from "express-validator";

const isDate = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value));

// Los campos "anulables" aceptan null para poder borrar el valor con PATCH.
const nullable = (name: string, check: (value: unknown) => boolean, message: string) =>
	body(name)
		.optional()
		.custom((value) => value === null || check(value))
		.withMessage(message);

const couponFields = (optional: boolean) => {
	const required = (name: string) => (optional ? body(name).optional() : body(name));
	return [
		required("name")
			.isString()
			.trim()
			.matches(/^[A-Za-z0-9_-]{3,30}$/)
			.withMessage("El código debe tener entre 3 y 30 caracteres: letras, números, - o _"),
		body("description").optional().isString().trim().isLength({ max: 200 }).withMessage("La descripción puede tener hasta 200 caracteres"),
		body("discountType").optional().isIn(["percentage", "fixed"]).withMessage("El tipo de descuento debe ser percentage o fixed"),
		required("value").isFloat({ gt: 0 }).withMessage("El valor debe ser mayor a 0").toFloat(),
		nullable("startsAt", isDate, "La fecha de inicio no es válida"),
		required("expiration").custom(isDate).withMessage("La fecha de vencimiento no es válida"),
		body("active").optional().isBoolean({ strict: true }).withMessage("active debe ser true o false"),
		body("uses")
			.optional()
			.custom((value) => value === false || (Number.isInteger(value) && value >= 1))
			.withMessage("uses debe ser un entero mayor o igual a 1, o false para ilimitado"),
		nullable("minAmount", (v) => typeof v === "number" && v >= 0, "El monto mínimo no puede ser negativo"),
		nullable("userId", (v) => typeof v === "string" && isValidObjectId(v), "Id de cliente inválido"),
		body("productIds").optional().isArray({ max: 200 }).withMessage("productIds debe ser una lista"),
		body("productIds.*").isMongoId().withMessage("Id de producto inválido"),
		body("categoryIds").optional().isArray({ max: 100 }).withMessage("categoryIds debe ser una lista"),
		body("categoryIds.*").isMongoId().withMessage("Id de categoría inválido"),
		body("subcategoryIds").optional().isArray({ max: 100 }).withMessage("subcategoryIds debe ser una lista"),
		body("subcategoryIds.*").isMongoId().withMessage("Id de sub-categoría inválido"),
		body("appliesTo").optional().isIn(["components", "kit"]).withMessage("appliesTo debe ser components o kit"),
	];
};

const createCouponBody = couponFields(false);

const updateCouponBody = [
	body().custom((value) => {
		if (!value || typeof value !== "object" || Object.keys(value).length === 0) {
			throw new Error("Enviá al menos un campo para actualizar el cupón");
		}
		return true;
	}),
	...couponFields(true),
];

const couponIdParam = [param("id").isMongoId().withMessage("Id de cupón inválido")];
const hardDeletePasswordBody = [
	body("password")
		.isString()
		.isLength({ min: 8, max: 72 })
		.withMessage("La contraseña debe tener entre 8 y 72 caracteres"),
];

const listCouponsQuery = [
	query("page").optional().isInt({ min: 1 }).withMessage("page debe ser mayor o igual a 1").toInt(),
	query("limit").optional().isInt({ min: 1, max: 50 }).withMessage("limit debe estar entre 1 y 50").toInt(),
];

// Lo usan el carrito y el checkout: el backend recalcula el importe con los precios actuales.
const validateCouponBody = [
	body("code").isString().trim().notEmpty().withMessage("Ingresá el código del cupón"),
	// El carrito puede tener solo productos, solo kits o ambos.
	body("items").optional().isArray({ max: 100 }).withMessage("items debe ser una lista"),
	body("items.*.product_id").isMongoId().withMessage("Id de producto inválido"),
	body("items.*.quantity").isInt({ min: 1, max: 1000 }).withMessage("Cantidad inválida").toInt(),
	body("kits").optional().isArray({ max: 20 }).withMessage("kits debe ser una lista"),
	body("kits.*.quantity").isInt({ min: 1, max: 100 }).withMessage("Cantidad de kits inválida").toInt(),
	body("kits.*.components").isArray({ min: 1, max: 50 }).withMessage("Un kit necesita componentes"),
	body("kits.*.components.*.product_id").isMongoId().withMessage("Id de producto inválido"),
	body("kits.*.components.*.quantity").isInt({ min: 1, max: 1000 }).withMessage("Cantidad inválida").toInt(),
	body().custom((value) => {
		if (!value?.items?.length && !value?.kits?.length) throw new Error("El carrito está vacío");
		return true;
	}),
];

export {
	couponIdParam,
	createCouponBody,
	hardDeletePasswordBody,
	listCouponsQuery,
	updateCouponBody,
	validateCouponBody,
};
