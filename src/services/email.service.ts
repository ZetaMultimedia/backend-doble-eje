import nodemailer from "nodemailer";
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

	send: async (message: EmailMessage) => {
		const config = getEmailConfig();
		if (!isEmailConfigured(config)) throw new Error("EMAIL-NOT-CONFIGURED");

		const transport = nodemailer.createTransport({
			host: config.host,
			port: config.port,
			secure: config.secure,
			auth: {
				user: config.user,
				pass: config.password,
			},
		});
		return transport.sendMail({
			from: config.from,
			to: message.to,
			subject: message.subject,
			text: message.text,
			html: message.html,
		});
	},
};

export type { EmailMessage };
