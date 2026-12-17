import { body } from "express-validator";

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

export { kitValidationBody };
