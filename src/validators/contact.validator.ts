import { body, param, query } from "express-validator";
import { INQUIRY_STATUS, INQUIRY_TYPE } from "../models/inquiry.model.js";

const PHONE_PATTERN = /^[0-9+()\s-]{6,30}$/;

// Text fields: trimmed and without control characters (new lines in the
// message are kept). React escapes the text when it shows it.
const text = (field: string) => body(field).isString().trim().stripLow(true);

function isTodayOrLater(value: Date) {
	const today = new Date();
	const todayDate = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
	const valueDate = Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
	return valueDate >= todayDate;
}

const createInquiryBody = [
	// Honeypot: a hidden field that people never fill. Bots usually do.
	body("website")
		.optional({ values: "falsy" })
		.custom(() => false)
		.withMessage("No se pudo enviar la consulta"),
	text("name")
		.isLength({ min: 2, max: 80 })
		.withMessage("El nombre debe tener entre 2 y 80 caracteres"),
	body("email")
		.isString()
		.trim()
		.isEmail()
		.withMessage("Email inválido")
		.isLength({ max: 120 })
		.withMessage("El email no puede superar los 120 caracteres")
		.toLowerCase(),
	body("type")
		.optional()
		.isIn(Object.values(INQUIRY_TYPE))
		.withMessage("type debe ser GENERAL o VISIT"),
	// Optional for a general question, required to schedule a visit.
	body("phone")
		.if((_value, { req }) => req.body?.type === INQUIRY_TYPE.VISIT)
		.exists({ values: "falsy" })
		.withMessage("El teléfono es obligatorio para solicitar una visita"),
	body("phone")
		.optional({ values: "falsy" })
		.isString()
		.trim()
		.matches(PHONE_PATTERN)
		.withMessage("Teléfono inválido"),
	body("preferredDate")
		.optional({ values: "falsy" })
		.isISO8601({ strict: true })
		.withMessage("La fecha preferida debe tener el formato AAAA-MM-DD")
		.toDate()
		.custom(isTodayOrLater)
		.withMessage("La fecha preferida no puede ser anterior a hoy"),
	text("preferredTime")
		.optional({ values: "falsy" })
		.isLength({ max: 50 })
		.withMessage("El horario preferido puede tener hasta 50 caracteres"),
	text("message")
		.isLength({ min: 10, max: 1000 })
		.withMessage("El mensaje debe tener entre 10 y 1000 caracteres"),
];

const inquiryIdParam = [param("id").isMongoId().withMessage("Id de consulta inválido")];

const listInquiriesQuery = [
	query("page").optional().isInt({ min: 1 }).withMessage("page debe ser un entero mayor a 0").toInt(),
	query("limit")
		.optional()
		.isInt({ min: 1, max: 50 })
		.withMessage("limit debe estar entre 1 y 50")
		.toInt(),
	query("status")
		.optional()
		.isIn(Object.values(INQUIRY_STATUS))
		.withMessage("Estado inválido"),
	query("type").optional().isIn(Object.values(INQUIRY_TYPE)).withMessage("Tipo inválido"),
];

const updateInquiryBody = [
	body().custom((value) => {
		if (
			!value ||
			(value.status === undefined && value.notes === undefined && value.scheduledVisitAt === undefined)
		) {
			throw new Error("Enviá status, notes o scheduledVisitAt para actualizar la consulta");
		}
		return true;
	}),
	body("status")
		.optional()
		.isIn(Object.values(INQUIRY_STATUS))
		.withMessage("Estado inválido"),
	text("notes")
		.optional()
		.isLength({ max: 1000 })
		.withMessage("Las notas pueden tener hasta 1000 caracteres"),
	body("scheduledVisitAt")
		.custom((value) => {
			if (value === undefined || value === null) return true;
			const iso8601 = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/;
			if (typeof value !== "string" || !iso8601.test(value) || Number.isNaN(Date.parse(value))) {
				throw new Error("La fecha programada debe tener un formato ISO 8601 válido");
			}
			return true;
		})
		.customSanitizer((value) => {
			if (value === undefined || value === null) return value;
			return new Date(value);
		}),
];

export { createInquiryBody, inquiryIdParam, listInquiriesQuery, updateInquiryBody };
