import { body } from "express-validator";

const availabilityPreferencesBody = [
	body("weekdays")
		.isArray({ max: 6 })
		.withMessage("Elegí hasta 6 días disponibles")
		.custom((days: unknown[]) => {
			if (!days.every((day) => Number.isInteger(day) && (day as number) >= 1 && (day as number) <= 6)) {
				throw new Error("Los días disponibles deben ser de lunes a sábado");
			}
			if (new Set(days).size !== days.length) throw new Error("No repitas días disponibles");
			return true;
		}),
];

export { availabilityPreferencesBody };
