import { body, param, query } from "express-validator";
import { INQUIRY_STATUS, INQUIRY_TYPE } from "../models/inquiry.model.js";

const PHONE_PATTERN = /^[0-9+()\s-]{6,30}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_AVAILABILITY_WINDOWS = 5;

// Text fields: trimmed and without control characters (new lines in the
// message are kept). React escapes the text when it shows it.
const text = (field: string) => body(field).isString().trim().stripLow(true);

function isTodayOrLater(value: Date) {
	const today = new Date();
	const todayDate = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
	const valueDate = Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
	return valueDate >= todayDate;
}

function minimumVisitDate() {
	const today = new Date();
	return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 2));
}

function isValidCalendarDate(value: string) {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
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
	body("availabilityWindows")
		.customSanitizer((value) => {
			if (typeof value !== "string") return value;
			try {
				return JSON.parse(value);
			} catch {
				return value;
			}
		})
		.if((_value, { req }) => req.body?.type === INQUIRY_TYPE.VISIT)
		.isArray({ min: 1, max: MAX_AVAILABILITY_WINDOWS })
		.withMessage("Elegí entre 1 y 5 opciones de disponibilidad"),
	body("availabilityWindows")
		.optional({ values: "falsy" })
		.custom((windows, { req }) => {
			if (req.body?.type !== INQUIRY_TYPE.VISIT) return true;
			if (windows === undefined) return true;
			if (!Array.isArray(windows) || windows.length > MAX_AVAILABILITY_WINDOWS) return false;
			const seen = new Set<string>();
			const minimumDate = minimumVisitDate();
			for (const window of windows) {
				if (
					!window ||
					typeof window !== "object" ||
					Object.keys(window).some((key) => !["date", "timeFrom", "timeTo"].includes(key))
				) {
					return false;
				}
				if (
					typeof window.date !== "string" ||
					typeof window.timeFrom !== "string" ||
					typeof window.timeTo !== "string" ||
					!isValidCalendarDate(window.date) ||
					!TIME_PATTERN.test(window.timeFrom) ||
					!TIME_PATTERN.test(window.timeTo) ||
					window.timeFrom >= window.timeTo
				) {
					return false;
				}
				const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(window.date);
				if (!dateParts) return false;
				const year = Number(dateParts[1]);
				const month = Number(dateParts[2]);
				const day = Number(dateParts[3]);
				const date = new Date(Date.UTC(year, month - 1, day));
				if (date < minimumDate) return false;
				const key = `${window.date}|${window.timeFrom}|${window.timeTo}`;
				if (seen.has(key)) return false;
				seen.add(key);
			}
			return true;
		})
		.withMessage("Las opciones deben tener fecha desde dentro de 2 días y un horario válido"),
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
