import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	createTransport: vi.fn(),
	sendMail: vi.fn(),
}));

vi.mock("nodemailer", () => ({
	default: { createTransport: mocks.createTransport },
}));

const { emailService } = await import("../src/services/email.service.js");

beforeEach(() => {
	vi.clearAllMocks();
	mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
	vi.stubEnv("EMAIL_SMTP_HOST", "smtp.gmail.com");
	vi.stubEnv("EMAIL_SMTP_PORT", "465");
	vi.stubEnv("EMAIL_SMTP_SECURE", "true");
	vi.stubEnv("EMAIL_SMTP_USER", "notifications@example.com");
	vi.stubEnv("EMAIL_SMTP_PASSWORD", "app-password");
	vi.stubEnv("EMAIL_FROM", "Doble Eje <notifications@example.com>");
});

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("email service", () => {
	it("reports disabled and refuses delivery when credentials are missing", async () => {
		vi.stubEnv("EMAIL_SMTP_USER", "");
		vi.stubEnv("EMAIL_SMTP_PASSWORD", "");
		vi.stubEnv("EMAIL_FROM", "");

		expect(emailService.status()).toMatchObject({
			configured: false,
			provider: "gmail-smtp",
		});
		await expect(
			emailService.send({
				to: "user@example.com",
				subject: "Test",
				text: "Test",
			}),
		).rejects.toThrow("EMAIL-NOT-CONFIGURED");
		expect(mocks.createTransport).not.toHaveBeenCalled();
	});

	it("maps an email message to Gmail SMTP sendMail", async () => {
		mocks.sendMail.mockResolvedValue({ messageId: "message-1" });

		const result = await emailService.send({
			to: "user@example.com",
			subject: "Confirmá tu cuenta",
			text: "Código de activación",
			html: "<p>Código de activación</p>",
		});

		expect(result).toEqual({ messageId: "message-1" });
		expect(mocks.createTransport).toHaveBeenCalledWith({
			host: "smtp.gmail.com",
			port: 465,
			secure: true,
			auth: {
				user: "notifications@example.com",
				pass: "app-password",
			},
		});
		expect(mocks.sendMail).toHaveBeenCalledWith({
			from: "Doble Eje <notifications@example.com>",
			to: "user@example.com",
			subject: "Confirmá tu cuenta",
			text: "Código de activación",
			html: "<p>Código de activación</p>",
		});
	});

	it("propagates provider errors without exposing credentials", async () => {
		mocks.sendMail.mockRejectedValue(new Error("SMTP unavailable"));

		await expect(
			emailService.send({
				to: "user@example.com",
				subject: "Test",
				text: "Test",
			}),
		).rejects.toThrow("SMTP unavailable");
	});
});
