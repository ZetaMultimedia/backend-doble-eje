interface ChatbotInput {
	message: string;
}

const chatbotUseCases = {
	reply: async ({ message }: ChatbotInput) => {
		const normalized = message.trim();
		return {
			reply:
				"Hola, soy el asistente de Doble Eje. Por el momento no puedo responder consultas personalizadas. Escribinos por la página de contacto y te ayudamos a la brevedad.",
			receivedLength: normalized.length,
		};
	},
};

export { chatbotUseCases };
