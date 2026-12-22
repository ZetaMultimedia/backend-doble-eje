import { body, param } from "express-validator";
import {
	FEATURE_ACTIONS,
	FEATURE_AVAILABILITY,
	FEATURE_KEY,
} from "../models/featureAccess.model.js";
import { USER_ROLE } from "../models/user.model.js";

const featureKeyParam = [
	param("featureKey").isIn(Object.values(FEATURE_KEY)).withMessage("Función inválida"),
];

const featureAccessUpdateBody = [
	body("availability")
		.isIn(Object.values(FEATURE_AVAILABILITY))
		.withMessage("Disponibilidad inválida"),
	body("permissions")
		.isObject()
		.withMessage("Permisos inválidos")
		.custom((permissions, { req }) => {
			const featureKey = req.params?.featureKey as FEATURE_KEY;
			const allowedActions = FEATURE_ACTIONS[featureKey];
			if (!allowedActions || !permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
				return false;
			}
			const roles = new Set<string>();
			return Object.entries(permissions).every(([role, actions]) => {
				if (
					!Object.values(USER_ROLE).includes(role as USER_ROLE) ||
					roles.has(role) ||
					!Array.isArray(actions) ||
					actions.some((action: unknown) => !allowedActions.includes(action as string))
				) {
					return false;
				}
				roles.add(role);
				return true;
			});
		})
		.withMessage("Permisos inválidos"),
	body().custom((value) => {
		if (!value || typeof value !== "object" || Array.isArray(value)) return false;
		return Object.keys(value).every((key) => ["availability", "permissions"].includes(key));
	}).withMessage("Solo se pueden actualizar disponibilidad y permisos"),
];

export { featureAccessUpdateBody, featureKeyParam };
