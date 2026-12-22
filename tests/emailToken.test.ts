import { describe, expect, it } from "vitest";
import { createEmailToken, hashEmailToken } from "../src/utils/emailToken.js";
import { USER_ROLE, UserModel } from "../src/models/user.model.js";

describe("email tokens", () => {
	it("creates a random token and stores only its hash representation", () => {
		const first = createEmailToken(60_000);
		const second = createEmailToken(60_000);

		expect(first.token).toMatch(/^[a-f0-9]{64}$/);
		expect(first.token).not.toBe(second.token);
		expect(first.tokenHash).toBe(hashEmailToken(first.token));
		expect(first.tokenHash).not.toBe(first.token);
		expect(first.expiresAt.getTime()).toBeGreaterThan(Date.now());
	});

	it("rejects invalid token lifetimes", () => {
		expect(() => createEmailToken(0)).toThrow("EMAIL-TOKEN-TTL-INVALID");
		expect(() => createEmailToken(-1)).toThrow("EMAIL-TOKEN-TTL-INVALID");
		expect(() => createEmailToken(Number.NaN)).toThrow("EMAIL-TOKEN-TTL-INVALID");
	});

	it("keeps legacy users verified by default", () => {
		const user = new UserModel({
			firstName: "Ana",
			lastName: "García",
			email: "ana@example.com",
			passwordHash: "hash",
			role: USER_ROLE.CLIENT,
		});
		expect(user.emailVerified).toBe(true);
	});
});
