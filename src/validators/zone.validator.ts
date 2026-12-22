import { body, param, query } from "express-validator";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const MAX_POINTS = 500;

const isPosition = (value: unknown): value is [number, number] =>
	Array.isArray(value) &&
	value.length === 2 &&
	value.every((number) => typeof number === "number" && Number.isFinite(number)) &&
	Math.abs(value[0] as number) <= 180 &&
	Math.abs(value[1] as number) <= 90;

// GeoJSON Polygon drawn on the map. Rings may come open (Leaflet): the use
// case closes them. MongoDB rejects rings whose edges cross each other.
function validateArea(area: unknown) {
	if (!area || typeof area !== "object") throw new Error("Dibujá la zona en el mapa");
	const { type, coordinates } = area as { type?: unknown; coordinates?: unknown };
	if (type !== "Polygon") throw new Error("La zona debe ser un polígono (type: Polygon)");
	if (!Array.isArray(coordinates) || coordinates.length === 0) {
		throw new Error("La zona no tiene coordenadas");
	}
	let points = 0;
	for (const ring of coordinates) {
		if (!Array.isArray(ring) || !ring.every(isPosition)) {
			throw new Error("Cada punto debe ser [longitud, latitud] dentro de los rangos válidos");
		}
		const distinct = new Set(ring.map((position) => position.join(","))).size;
		if (distinct < 3) throw new Error("La zona necesita al menos 3 puntos distintos");
		points += ring.length;
	}
	if (points > MAX_POINTS) throw new Error(`La zona puede tener hasta ${MAX_POINTS} puntos`);
	return true;
}

function validateDays(days: unknown) {
	if (!Array.isArray(days) || days.length === 0) throw new Error("Elegí al menos un día de entrega");
	if (!days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) {
		throw new Error("Los días van de 0 (domingo) a 6 (sábado)");
	}
	if (new Set(days).size !== days.length) throw new Error("Hay días de entrega repetidos");
	return true;
}

const zoneFields = (optional: boolean) => {
	const field = (name: string) => (optional ? body(name).optional() : body(name));
	return [
		field("name")
			.isString()
			.trim()
			.isLength({ min: 2, max: 60 })
			.withMessage("El nombre debe tener entre 2 y 60 caracteres"),
		body("description")
			.optional()
			.isString()
			.trim()
			.isLength({ max: 255 })
			.withMessage("La descripción puede tener hasta 255 caracteres"),
		field("area").custom(validateArea),
		field("deliveryDays").custom(validateDays),
		body("color").optional().matches(HEX_COLOR).withMessage("El color debe ser hexadecimal, ej. #c8101c"),
		body("active").optional().isBoolean({ strict: true }).withMessage("active debe ser true o false"),
	];
};

const createZoneBody = zoneFields(false);

const updateZoneBody = [
	body().custom((value) => {
		const keys = ["name", "description", "area", "deliveryDays", "color", "active"];
		if (!value || !keys.some((key) => value[key] !== undefined)) {
			throw new Error("Enviá al menos un campo para actualizar la zona");
		}
		return true;
	}),
	...zoneFields(true),
];

const zoneIdParam = [param("id").isMongoId().withMessage("Id de zona inválido")];
const hardDeletePasswordBody = [
	body("password")
		.isString()
		.isLength({ min: 8, max: 72 })
		.withMessage("La contraseña debe tener entre 8 y 72 caracteres"),
];

const listZonesQuery = [
	query("includeInactive")
		.optional()
		.isBoolean()
		.withMessage("includeInactive debe ser true o false")
		.toBoolean(),
];

// The point of a delivery address (from the checkout map).
const lookupQuery = [
	query("lat")
		.exists({ values: "falsy" })
		.withMessage("Falta la latitud")
		.bail()
		.isFloat({ min: -90, max: 90 })
		.withMessage("Latitud inválida")
		.toFloat(),
	query("lng")
		.exists({ values: "falsy" })
		.withMessage("Falta la longitud")
		.bail()
		.isFloat({ min: -180, max: 180 })
		.withMessage("Longitud inválida")
		.toFloat(),
];

export { createZoneBody, hardDeletePasswordBody, listZonesQuery, lookupQuery, updateZoneBody, zoneIdParam };
