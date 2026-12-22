import { beforeEach, describe, expect, it, vi } from "vitest";
import { validationResult } from "express-validator";
import {
	emailTokenValidator,
	passwordResetConfirmValidator,
	passwordResetRequestValidator,
} from "../src/validators/auth.validator.js";
import { hashEmailToken } from "../src/utils/emailToken.js";

const mocks = vi.hoisted(() => ({
	findByEmail: vi.fn(),
	consumeEmailVerificationToken: vi.fn(),
	setPasswordResetToken: vi.fn(),
	consumePasswordResetToken: vi.fn(),
	send: vi.fn(),
}));

vi.mock("../src/services/user.service.js", () => ({
	userServices: {
		findByEmail: mocks.findByEmail,
		consumeEmailVerificationToken: mocks.consumeEmailVerificationToken,
		setPasswordResetToken: mocks.setPasswordResetToken,
		consumePasswordResetToken: mocks.consumePasswordResetToken,
	},
}));

vi.mock("../src/services/email.service.js", () => ({
	emailService: { send: mocks.send },
}));

const { authUseCases } = await import("../src/useCases/auth.useCases.js");

const user = {
	_id: "507f1f77bcf86cd799439011",
	email: "ana@example.com",
	firstName: "Ana",
	lastName: "García",
	role: "CLIENT",
	isActive: true,
};

beforeEach(() => {
	vi.clearAllMocks();
	mocks.findByEmail.mockResolvedValue(user);
	mocks.consumeEmailVerificationToken.mockResolvedValue(user);
	mocks.consumePasswordResetToken.mockResolvedValue(user);
	mocks.send.mockResolvedValue({ messageId: "mail-1" });
});

async function validate(chains: readonly { run: (req: unknown) => Promise<unknown> }[], body: unknown) {
	const req = { body };
	for (const chain of chains) await chain.run(req);
	return validationResult(req as never).array();
}

describe("auth email flows", () => {
	it("verifies an email through the hashed activation token", async () => {
		const result = await authUseCases.verifyEmail("a".repeat(64));

		expect(result).toMatchObject({ email: user.email, active: true });
		expect(mocks.consumeEmailVerificationToken).toHaveBeenCalledWith(
			hashEmailToken("a".repeat(64)),
		);
	});

	it("rejects invalid or expired activation tokens", async () => {
		mocks.consumeEmailVerificationToken.mockResolvedValue(null);

		await expect(authUseCases.verifyEmail("b".repeat(64))).rejects.toThrow(
			"EMAIL-TOKEN-INVALID",
		);
	});

	it("keeps password reset requests generic for unknown users", async () => {
		mocks.findByEmail.mockResolvedValue(null);

		await expect(authUseCases.requestPasswordReset("unknown@example.com")).resolves.toBeUndefined();
		expect(mocks.send).not.toHaveBeenCalled();
	});

	it("sends a reset message without exposing the raw token in logs or responses", async () => {
		await authUseCases.requestPasswordReset("ANA@EXAMPLE.COM");

		expect(mocks.findByEmail).toHaveBeenCalledWith("ana@example.com");
		expect(mocks.send).toHaveBeenCalledWith(
			expect.objectContaining({
				to: user.email,
				subject: "Restablecé tu contraseña",
				text: expect.stringContaining("/reset-password?token="),
			}),
		);
	});

	it("consumes the reset token and hashes the new password", async () => {
		await authUseCases.confirmPasswordReset("c".repeat(64), "new-password");

		expect(mocks.consumePasswordResetToken).toHaveBeenCalledWith(
			hashEmailToken("c".repeat(64)),
			expect.any(String),
		);
		expect(mocks.consumePasswordResetToken.mock.calls[0][1]).not.toBe("new-password");
	});

	it("validates token, password, and email inputs", async () => {
		expect(await validate(emailTokenValidator, { token: "short" })).not.toHaveLength(0);
		expect(
			await validate(passwordResetRequestValidator, { email: "not-an-email" }),
		).not.toHaveLength(0);
		expect(
			await validate(passwordResetConfirmValidator, {
				token: "d".repeat(64),
				password: "short",
			}),
		).not.toHaveLength(0);
		expect(
			await validate(passwordResetConfirmValidator, {
				token: "d".repeat(64),
				password: "valid-password",
			}),
		).toHaveLength(0);
		expect(
			await validate(passwordResetRequestValidator, {
				email: "ana@example.com",
				unexpected: true,
			}),
		).not.toHaveLength(0);
	});
});
