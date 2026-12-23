import { NextFunction, Request, Response } from "express";
import { AUTH_COOKIE_NAME } from "../config/auth.config.js";
import { USER_ROLE } from "../models/user.model.js";
import { userServices } from "../services/user.service.js";
import { verifyAccessToken } from "../utils/token.js";

const ADMIN_ROLES = [USER_ROLE.ADMIN, USER_ROLE.MASTER_ADMIN];
const OPERATIONAL_ROLES = [...ADMIN_ROLES, USER_ROLE.DRIVER, USER_ROLE.CONTRACTOR];

// The session lives in an HttpOnly cookie. The Bearer header is only a
// fallback for tools like Postman and for automated tests.
function readToken(req: Request): string | undefined {
	const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
	if (typeof cookieToken === "string" && cookieToken) return cookieToken;

	const authorization = req.headers.authorization;
	if (authorization?.startsWith("Bearer ")) return authorization.slice(7);
	return undefined;
}

type SessionUser = NonNullable<Request["user"]>;
type SessionResult = { user: SessionUser } | { error: string };

// Checks the token and loads the user. The role always comes from the
// database, not from the token, so a role change takes effect immediately.
async function resolveSession(token: string): Promise<SessionResult> {
	let userId: string;
	try {
		userId = verifyAccessToken(token).id;
	} catch {
		return { error: "Sesión inválida o expirada" };
	}

	const user = await userServices.findById(userId);
	if (!user) return { error: "Usuario no encontrado" };

	const rawUser = user as { isActive?: boolean; active?: boolean };
	const isActive =
		rawUser.isActive === false || rawUser.active === false
			? false
			: (rawUser.isActive ?? rawUser.active ?? false);
	if (!isActive) return { error: "Usuario inactivo" };

	return {
		user: {
			id: String(user._id),
			email: user.email,
			role: user.role ?? USER_ROLE.CLIENT,
		},
	};
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
	const token = readToken(req);
	if (!token) {
		return res.status(401).json({ message: "Sesión requerida" });
	}

	try {
		const session = await resolveSession(token);
		if ("error" in session) {
			return res.status(401).json({ message: session.error });
		}
		req.user = session.user;
		next();
	} catch (error) {
		next(error);
	}
}

// Public routes that show more to admins (inactive categories and products).
// A valid session sets req.user; no session, or an expired or invalid one,
// continues as an anonymous visitor instead of failing with 401, so a stale
// cookie never breaks the public catalog.
async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
	const token = readToken(req);
	if (!token) return next();

	try {
		const session = await resolveSession(token);
		if ("user" in session) req.user = session.user;
		next();
	} catch (error) {
		next(error);
	}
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

export { ADMIN_ROLES, OPERATIONAL_ROLES, optionalAuth, requireAuth, requireRoles };
