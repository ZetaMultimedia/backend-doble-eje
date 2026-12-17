import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { ChatbotServiceError } from "../services/groq.service.js";
import { chatbotUseCases } from "../useCases/chatbot.useCases.js";

function handleChatbotError(res: Response, error: unknown) {
	if (error instanceof ChatbotServiceError) {
		switch (error.code) {
			case "CHATBOT_NOT_CONFIGURED":
				return res.status(503).json({
					message:
						"El asistente no está disponible en este momento. Intentá más tarde.",
				});
			case "CHATBOT_TIMEOUT":
				return res.status(504).json({
					message:
						"El asistente tardó demasiado en responder. Intentá nuevamente.",
				});
			case "CHATBOT_RATE_LIMITED":
				return res.status(429).json({
					message:
						"El asistente recibió muchas consultas. Intentá de nuevo en unos minutos.",
				});
			case "CHATBOT_INVALID_RESPONSE":
			case "CHATBOT_UNAVAILABLE":
			default:
				return res.status(502).json({
					message:
						"No pudimos obtener una respuesta del asistente. Intentá nuevamente.",
				});
		}
	}

	console.error("Error en chatbot ask");
	return res.status(500).json({ message: "Error interno del servidor" });
}

export const chatbotControllers = {
	ask: async (req: Request, res: Response) => {
		try {
			const data = matchedData(req, { locations: ["body"] });
			const result = await chatbotUseCases.reply({
				message: data.message,
			});
			return res.status(200).json(result);
		} catch (error) {
			return handleChatbotError(res, error);
		}
	},
};
