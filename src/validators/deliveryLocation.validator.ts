import { body } from "express-validator";

export const deliveryLocationBodyValidator = [
	body("address").optional().isString().trim().isLength({ max: 500 }),
	body("postalCode").optional().isString().trim().isLength({ min: 3, max: 20 }),
	body("city").optional().isString().trim().isLength({ max: 100 }),
	body("province").optional().isString().trim().isLength({ max: 100 }),
	body("availableForShipping").optional().isBoolean().toBoolean(),
	body("reference").optional().isString().trim().isLength({ max: 300 }),
	body("longitude").isFloat({ min: -180, max: 180 }).toFloat().withMessage("longitude debe estar entre -180 y 180"),
	body("latitude").isFloat({ min: -90, max: 90 }).toFloat().withMessage("latitude debe estar entre -90 y 90"),
	body().custom((value) => {
		const allowed = ["address", "postalCode", "city", "province", "availableForShipping", "reference", "longitude", "latitude"];
		return value && Object.keys(value).every((key) => allowed.includes(key));
	}).withMessage("Solo se admiten los datos de ubicación"),
];
