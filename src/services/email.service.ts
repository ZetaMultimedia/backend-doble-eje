import { getEmailConfig, isEmailConfigured } from "../config/email.config.js";

interface EmailMessage {
	to: string;
	subject: string;
	text: string;
	html?: string;
}

export const emailService = {
	status: () => ({
		configured: isEmailConfigured(),
		provider: "gmail-smtp",
	}),

	send: async (_message: EmailMessage) => {
		if (!isEmailConfigured()) throw new Error("EMAIL-NOT-CONFIGURED");
		// SMTP transport is intentionally added after Gmail credentials are configured.
		void getEmailConfig();
		throw new Error("EMAIL-PROVIDER-NOT-IMPLEMENTED");
	},
};

export type { EmailMessage };
