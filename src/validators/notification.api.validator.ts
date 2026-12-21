import { param, query } from "express-validator";

const notificationIdParam = [param("id").isMongoId().withMessage("Notificación inválida")];

const notificationListQuery = [
	query("page").optional().isInt({ min: 1, max: 100000 }).toInt().withMessage("Página inválida"),
	query("limit").optional().isInt({ min: 1, max: 50 }).toInt().withMessage("Límite inválido"),
];

export { notificationIdParam, notificationListQuery };
