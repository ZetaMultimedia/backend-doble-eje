import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { chatbotUseCases } from "../useCases/chatbot.useCases.js";

export const chatbotControllers = {
	ask: async (req: Request, res: Response) => {
		try {
			const data = matchedData(req, { locations: ["body"] });
			const result = await chatbotUseCases.reply({
				message: data.message,
			});
			return res.status(200).json(result);
		} catch (error) {
			console.error("Error en chatbot ask", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
};
