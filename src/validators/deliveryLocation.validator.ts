import { body } from "express-validator";

export const deliveryLocationBodyValidator = [
	body("address").optional().isString().trim().isLength({ max: 500 }),
	body("reference").optional().isString().trim().isLength({ max: 300 }),
	body("longitude").isFloat({ min: -180, max: 180 }).toFloat().withMessage("longitude debe estar entre -180 y 180"),
	body("latitude").isFloat({ min: -90, max: 90 }).toFloat().withMessage("latitude debe estar entre -90 y 90"),
	body().custom((value) => {
		const allowed = ["address", "reference", "longitude", "latitude"];
		return value && Object.keys(value).every((key) => allowed.includes(key));
	}).withMessage("Solo se admiten los datos de ubicación"),
];
