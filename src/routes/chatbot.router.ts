import { Router } from "express";
import { chatbotControllers } from "../controllers/chatbot.controller.js";
import { createChatbotRateLimiter } from "../middleware/security.js";
import { handleValidation } from "../validators/auth.validator.js";
import { chatbotBody } from "../validators/chatbot.validator.js";

const chatbotRouter = Router();

chatbotRouter.post(
	"/",
	createChatbotRateLimiter(),
	chatbotBody,
	handleValidation,
	chatbotControllers.ask,
);

export { chatbotRouter };
