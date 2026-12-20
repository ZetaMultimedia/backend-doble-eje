import type { CookieOptions } from "express";

const AUTH_COOKIE_NAME = "access_token";

type SameSite = "lax" | "strict" | "none";

function getJwtSecret(): string {
	// JWT_KEY is the legacy name, still used by older tests and .env files.
	const secret = process.env.JWT_SECRET ?? process.env.JWT_KEY;
	if (!secret) throw new Error("JWT_SECRET no está configurada");
	return secret;
}

function getJwtSecrets(): string[] {
	const secrets = [process.env.JWT_SECRET, process.env.JWT_KEY]
		.map((secret) => secret?.trim())
		.filter((secret): secret is string => Boolean(secret));
	return [...new Set(secrets)];
}

function getJwtExpiresIn(): string {
	return process.env.JWT_EXPIRES_IN || "1d";
}

function getSameSite(): SameSite {
	const value = (process.env.COOKIE_SAMESITE || "lax").toLowerCase();
	if (value === "strict" || value === "none") return value;
	return "lax";
}

// Base cookie options. clearCookie must receive the same options (minus maxAge)
// or the browser will keep the cookie.
function getAuthCookieOptions(): CookieOptions {
	const sameSite = getSameSite();
	return {
		httpOnly: true,
		// SameSite=None is only accepted by browsers over HTTPS.
		secure: process.env.NODE_ENV === "production" || sameSite === "none",
		sameSite,
		path: "/",
	};
}

export { AUTH_COOKIE_NAME, getAuthCookieOptions, getJwtExpiresIn, getJwtSecret, getJwtSecrets };
