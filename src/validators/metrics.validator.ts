import { query } from "express-validator";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const PAYMENT_METHODS = ["CASH", "DIRECT_WIRE"];
const PAYMENT_STATUSES = ["PENDING", "RECEIPT_SENT", "IN_REVIEW", "APPROVED", "REJECTED", "CANCELLED"];

const dateQuery = (name: string) =>
	query(name)
		.optional()
		.matches(DATE_ONLY)
		.bail()
		.isISO8601({ strict: true })
		.withMessage(`${name} debe ser una fecha válida (AAAA-MM-DD)`);

const idQuery = (name: string) =>
	query(name).optional().isMongoId().withMessage(`${name} no es un id válido`);

const metricsQuery = [
	dateQuery("from"),
	dateQuery("to").custom((to, { req }) => {
		const from = req.query?.from;
		if (typeof from === "string" && from > to) throw new Error("from no puede ser posterior a to");
		return true;
	}),
	idQuery("zone"),
	idQuery("customer"),
	idQuery("product"),
    idQuery("kit"),
	query("method").optional().isIn(PAYMENT_METHODS).withMessage("method debe ser CASH o DIRECT_WIRE"),
	query("status").optional().isIn(PAYMENT_STATUSES).withMessage("status de pago inválido"),
	query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("limit debe ir de 1 a 100").toInt(),
];

export { metricsQuery };