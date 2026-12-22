import { createHash, randomBytes } from "node:crypto";

const DEFAULT_TOKEN_TTL_MS = 30 * 60 * 1000;

function hashEmailToken(token: string) {
	return createHash("sha256").update(token, "utf8").digest("hex");
}

function createEmailToken(ttlMs = DEFAULT_TOKEN_TTL_MS) {
	if (!Number.isInteger(ttlMs) || ttlMs <= 0) {
		throw new Error("EMAIL-TOKEN-TTL-INVALID");
	}
	const token = randomBytes(32).toString("hex");
	return {
		token,
		tokenHash: hashEmailToken(token),
		expiresAt: new Date(Date.now() + ttlMs),
	};
}

export { createEmailToken, hashEmailToken };
