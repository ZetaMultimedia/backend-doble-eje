import { NextFunction, Request, Response } from "express";
import { AUTH_COOKIE_NAME } from "../config/auth.config.js";
import { USER_ROLE } from "../models/user.model.js";
import { userServices } from "../services/user.service.js";
import { verifyAccessToken } from "../utils/token.js";

const ADMIN_ROLES = [USER_ROLE.ADMIN, USER_ROLE.MASTER_ADMIN];

// The session lives in an HttpOnly cookie. The Bearer header is only a
// fallback for tools like Postman and for automated tests.
function readToken(req: Request): string | undefined {
	const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
	if (typeof cookieToken === "string" && cookieToken) return cookieToken;

	const authorization = req.headers.authorization;
	if (authorization?.startsWith("Bearer ")) return authorization.slice(7);
	return undefined;
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
	const token = readToken(req);
	if (!token) {
		return res.status(401).json({ message: "Sesión requerida" });
	}

	let userId: string;
	try {
		userId = verifyAccessToken(token).id;
	} catch {
		return res.status(401).json({ message: "Sesión inválida o expirada" });
	}

	try {
		const user = await userServices.findById(userId);
		if (!user) {
			return res.status(401).json({ message: "Usuario no encontrado" });
		}
		const rawUser = user as { isActive?: boolean; active?: boolean };
		const isActive =
			rawUser.isActive === false || rawUser.active === false
				? false
				: (rawUser.isActive ?? rawUser.active ?? false);
		if (!isActive) {
			return res.status(401).json({ message: "Usuario inactivo" });
		}

		// The role always comes from the database, not from the token, so a
		// role change takes effect immediately.
		req.user = {
			id: String(user._id),
			email: user.email,
			role: user.role ?? USER_ROLE.CLIENT,
		};
		next();
	} catch (error) {
		next(error);
	}
}

// Public routes that show more to admins (e.g. inactive categories): with a
// session it behaves like requireAuth, without one it lets the request through.
function optionalAuth(req: Request, res: Response, next: NextFunction) {
	if (!readToken(req)) return next();
	return requireAuth(req, res, next);
}

function requireRoles(...allowedRoles: USER_ROLE[]) {
	return (req: Request, res: Response, next: NextFunction) => {
		if (!req.user) {
			return res.status(401).json({ message: "Sesión requerida" });
		}
		if (!allowedRoles.includes(req.user.role)) {
			return res
				.status(403)
				.json({ message: "No tenés permisos para realizar esta acción" });
		}
		next();
	};
}

export { ADMIN_ROLES, optionalAuth, requireAuth, requireRoles };
