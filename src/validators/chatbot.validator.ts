import { body } from "express-validator";

const chatbotBody = [
	// Honeypot: a hidden field that people never fill. Bots usually do.
	body("website")
		.optional({ values: "falsy" })
		.custom(() => false)
		.withMessage("No se pudo enviar el mensaje"),
	body("message")
		.isString()
		.withMessage("El mensaje debe ser texto")
		.bail()
		.trim()
		.notEmpty()
		.withMessage("El mensaje es obligatorio")
		.isLength({ max: 1000 })
		.withMessage("El mensaje no puede superar los 1000 caracteres"),
];

export { chatbotBody };
