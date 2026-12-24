import { body } from "express-validator";

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function validateWeekly(value: unknown) {
	if (!Array.isArray(value) || value.some((entry) => !entry || typeof entry !== "object")) {
		throw new Error("La disponibilidad semanal es inválida");
	}
	const days = value as Array<{ day?: unknown; windows?: unknown }>;
	if (new Set(days.map((entry) => entry.day)).size !== days.length) {
		throw new Error("No puede haber días repetidos");
	}
	for (const entry of days) {
		if (!Number.isInteger(entry.day) || (entry.day as number) < 0 || (entry.day as number) > 6) {
			throw new Error("Los días van de 0 (domingo) a 6 (sábado)");
		}
		if (!Array.isArray(entry.windows) || entry.windows.length === 0) {
			throw new Error("Cada día debe tener al menos un horario");
		}
		let previousEnd = -1;
		for (const window of entry.windows as Array<{ start?: unknown; end?: unknown }>) {
			if (typeof window.start !== "string" || !CLOCK.test(window.start) || typeof window.end !== "string" || !CLOCK.test(window.end)) {
				throw new Error("Cada horario debe usar HH:mm");
			}
			const start = Number(window.start.slice(0, 2)) * 60 + Number(window.start.slice(3));
			const end = Number(window.end.slice(0, 2)) * 60 + Number(window.end.slice(3));
			if (end <= start || start < previousEnd) throw new Error("Los horarios deben ser consecutivos y no superponerse");
			previousEnd = end;
		}
	}
	return true;
}

const updateBusinessHoursBody = [
	body("weekly").custom(validateWeekly),
	body("holidays")
		.isArray({ max: 366 })
		.withMessage("La lista de feriados es inválida")
		.custom((value: unknown[]) => {
			if (!value.every((date) => typeof date === "string" && DATE.test(date))) {
				throw new Error("Los feriados deben usar YYYY-MM-DD");
			}
			if (new Set(value).size !== value.length) throw new Error("No puede haber feriados repetidos");
			return true;
		}),
];

export { updateBusinessHoursBody };
