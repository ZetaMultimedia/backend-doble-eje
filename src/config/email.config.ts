interface EmailConfig {
	host: string;
	port: number;
	secure: boolean;
	user: string;
	password: string;
	from: string;
}

function getEmailConfig(): EmailConfig {
	return {
		host: process.env.EMAIL_SMTP_HOST?.trim() || "smtp.gmail.com",
		port: Number(process.env.EMAIL_SMTP_PORT ?? 465),
		secure: (process.env.EMAIL_SMTP_SECURE ?? "true").toLowerCase() === "true",
		user: process.env.EMAIL_SMTP_USER?.trim() ?? "",
		password: process.env.EMAIL_SMTP_PASSWORD ?? "",
		from: process.env.EMAIL_FROM?.trim() ?? "",
	};
}

function isEmailConfigured(config = getEmailConfig()) {
	return Boolean(
		config.host &&
			Number.isInteger(config.port) &&
			config.port > 0 &&
			config.user &&
			config.password &&
			config.from,
	);
}

export type { EmailConfig };
export { getEmailConfig, isEmailConfigured };
