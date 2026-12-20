import jwt, { type SignOptions } from "jsonwebtoken";
import { getJwtExpiresIn, getJwtSecret, getJwtSecrets } from "../config/auth.config.js";
import type { USER_ROLE } from "../models/user.model.js";

interface AccessTokenPayload {
	id: string;
	role: USER_ROLE;
}

// Claims are limited to the user id, the role and the expiration.
function signAccessToken(payload: AccessTokenPayload) {
	const token = jwt.sign({ id: payload.id, role: payload.role }, getJwtSecret(), {
		expiresIn: getJwtExpiresIn() as SignOptions["expiresIn"],
	});
	const decoded = jwt.decode(token);
	const exp =
		decoded && typeof decoded === "object" && decoded.exp ? decoded.exp : 0;
	return { token, expiresAt: new Date(exp * 1000) };
}

function verifyAccessToken(token: string): AccessTokenPayload {
	let payload: string | jwt.JwtPayload | undefined;
	let lastError: unknown;
	for (const secret of getJwtSecrets()) {
		try {
			payload = jwt.verify(token, secret);
			break;
		} catch (error) {
			lastError = error;
		}
	}
	if (!payload) {
		throw lastError instanceof Error ? lastError : new Error("INVALID-TOKEN");
	}
	if (typeof payload === "string" || typeof payload.id !== "string") {
		throw new Error("INVALID-TOKEN");
	}
	return { id: payload.id, role: payload.role };
}

export type { AccessTokenPayload };
export { signAccessToken, verifyAccessToken };
