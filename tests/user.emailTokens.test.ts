import { beforeEach, describe, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({
	findByIdAndUpdate: vi.fn(),
	findOne: vi.fn(),
}));

vi.mock("../src/models/user.model.js", () => ({
	UserModel: model,
	USER_ROLE: { CLIENT: "CLIENT" },
}));

const { userServices } = await import("../src/services/user.service.js");

beforeEach(() => {
	vi.clearAllMocks();
	model.findOne.mockReturnValue({ select: vi.fn() });
});

describe("user email token persistence", () => {
	it("rejects expired token setters", async () => {
		await expect(
			userServices.setEmailVerificationToken("user-1", "hash", new Date(Date.now() - 1)),
		).rejects.toThrow("EMAIL-TOKEN-EXPIRY-INVALID");
		await expect(
			userServices.setPasswordResetToken("user-1", "hash", new Date(Date.now() - 1)),
		).rejects.toThrow("EMAIL-TOKEN-EXPIRY-INVALID");
		expect(model.findByIdAndUpdate).not.toHaveBeenCalled();
	});

	it("finds reset tokens only through the expiring-token projection", async () => {
		const query = { select: vi.fn() };
		model.findOne.mockReturnValue(query);

		userServices.findByPasswordResetToken("reset-hash");

		expect(model.findOne).toHaveBeenCalledWith({
			passwordResetTokenHash: "reset-hash",
			passwordResetExpiresAt: { $gt: expect.any(Date) },
		});
		expect(query.select).toHaveBeenCalledWith(
			"-passwordHash +passwordResetTokenHash +passwordResetExpiresAt",
		);
	});

	it("excludes password hashes from token setter results", async () => {
		const query = { select: vi.fn() };
		model.findByIdAndUpdate.mockReturnValue(query);
		const expiresAt = new Date(Date.now() + 60_000);

		userServices.setEmailVerificationToken("user-1", "activation-hash", expiresAt);
		expect(query.select).toHaveBeenCalledWith("-passwordHash");

		userServices.setPasswordResetToken("user-1", "reset-hash", expiresAt);
		expect(query.select).toHaveBeenCalledTimes(2);
		expect(query.select).toHaveBeenLastCalledWith("-passwordHash");
	});
});
