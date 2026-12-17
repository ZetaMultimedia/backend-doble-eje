import { buildChatbotContext } from "../services/chatbot-context.service.js";
import { generateChatbotReply } from "../services/groq.service.js";

interface ChatbotInput {
	message: string;
}

const chatbotUseCases = {
	reply: async ({ message }: ChatbotInput) => {
		const normalized = message.trim();
		const context = await buildChatbotContext();
		const reply = await generateChatbotReply(normalized, context);
		return { reply, receivedLength: normalized.length };
	},
};

export { chatbotUseCases };
