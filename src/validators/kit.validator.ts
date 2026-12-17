import { body, param, query } from "express-validator";

const MAX_IDS = 50;

function isIdList(value: unknown) {
	if (!Array.isArray(value) || value.length > MAX_IDS) {
		throw new Error(`Debe ser una lista de hasta ${MAX_IDS} sub-categorías`);
	}
	if (!value.every((id) => typeof id === "string" && /^[a-f\d]{24}$/i.test(id))) {
		throw new Error("Hay un id de sub-categoría inválido");
	}
	return true;
}

// compatibility: { requiredSubcategoryIds, allowedSubcategoryIds, combinations }
function isCompatibility(value: unknown) {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		throw new Error("compatibility debe ser un objeto con las reglas del kit");
	}
	const rule = value as Record<string, unknown>;
	const allowedKeys = ["requiredSubcategoryIds", "allowedSubcategoryIds", "combinations"];
	if (Object.keys(rule).some((key) => !allowedKeys.includes(key))) {
		throw new Error(`compatibility solo acepta ${allowedKeys.join(", ")}`);
	}
	if (rule.requiredSubcategoryIds !== undefined) isIdList(rule.requiredSubcategoryIds);
	if (rule.allowedSubcategoryIds !== undefined) isIdList(rule.allowedSubcategoryIds);
	if (rule.combinations !== undefined) {
		if (!Array.isArray(rule.combinations) || rule.combinations.length > 20) {
			throw new Error("combinations debe ser una lista de hasta 20 combinaciones");
		}
		for (const combination of rule.combinations as Record<string, unknown>[]) {
			if (!combination || typeof combination !== "object") throw new Error("Combinación inválida");
			isIdList(combination.subcategoryIds);
			if ((combination.subcategoryIds as unknown[]).length === 0) {
				throw new Error("Cada combinación necesita al menos una sub-categoría");
			}
			const quantity = combination.quantity ?? 1;
			if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 100) {
				throw new Error("La cantidad de cada combinación va de 1 a 100");
			}
		}
	}
	return true;
}

const kitFields = (optional: boolean) => {
	const field = (name: string) => (optional ? body(name).optional() : body(name));
	return [
		field("name")
			.isString()
			.trim()
			.isLength({ min: 2, max: 120 })
			.withMessage("El nombre debe tener entre 2 y 120 caracteres"),
		field("compatibility").custom(isCompatibility),
		body("active").optional().isBoolean({ strict: true }).withMessage("active debe ser true o false"),
	];
};

const createKitBody = kitFields(false);

const updateKitBody = [
	body().custom((value) => {
		if (!value || !["name", "compatibility", "active"].some((key) => value[key] !== undefined)) {
			throw new Error("Enviá name, compatibility o active para actualizar el kit");
		}
		return true;
	}),
	...kitFields(true),
];

const kitIdParam = [param("id").isMongoId().withMessage("Id de kit inválido")];

const listKitsQuery = [
	query("includeInactive")
		.optional()
		.isBoolean()
		.withMessage("includeInactive debe ser true o false")
		.toBoolean(),
];

const kitValidationBody = [
	body("quantity").optional().isInt({ min: 1, max: 100 }).withMessage("Cantidad de kits inválida").toInt(),
	body("kit_id").optional().isMongoId().withMessage("Id de kit inválido"),
	body("rule_id").optional().isMongoId().withMessage("Id de regla inválido"),
	body("components")
		.isArray({ min: 1, max: 50 })
		.withMessage("El kit debe tener entre 1 y 50 componentes"),
	body("components.*.product_id").isMongoId().withMessage("Id de producto inválido"),
	body("components.*.quantity")
		.isInt({ min: 1, max: 1000 })
		.withMessage("Cantidad de componente inválida")
		.toInt(),
];

export { createKitBody, kitIdParam, kitValidationBody, listKitsQuery, updateKitBody };
