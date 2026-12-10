import { NextFunction, Response, Request } from "express";
import { isValidObjectId } from "mongoose";
import { USER_ROLE, UserModel } from "../models/user.model.js";
import jwt from "jsonwebtoken";

declare global {
	namespace Express {
		interface Request {
			user?: {
				id: string;
				email: string;
				role: USER_ROLE;
			};
		}
	}
}

async function verifyToken(req: Request, res: Response, next: NextFunction) {
	const authorization = req.headers.authorization;
	if (!authorization?.startsWith("Bearer ")) {
		return res.status(401).json({
			message: "Token de autenticación requerido",
		});
	}

	const jwtSecret = process.env.JWT_SECRET ?? process.env.JWT_KEY;
	if (!jwtSecret) {
		return res.status(500).json({
			message: "El servidor no tiene configurada autenticación",
		});
	}

	try {
		const payload = jwt.verify(authorization.slice(7), jwtSecret, {
			algorithms: ["HS256"],
		});
		if (
			typeof payload === "string" ||
			typeof payload.id !== "string" ||
			!isValidObjectId(payload.id)
		) {
			return res.status(401).json({ message: "Token inválido" });
		}
		const user = await UserModel.findById(payload.id).select(
			"email role isActive",
		);
		if (!user) {
			return res.status(401).json({ message: "Usuario no encontrado" });
		}
		if (!user.isActive) {
			return res.status(401).json({ message: "Usuario inactivo" });
		}

		req.user = {
			id: String(user._id),
			email: user.email,
			role: user.role ?? USER_ROLE.CLIENT,
		};
		next();
	} catch {
		return res.status(401).json({ message: "Token inválido" });
	}
}

function authorizeRoles(...allowedRoles: USER_ROLE[]) {
	return (req: Request, res: Response, next: NextFunction) => {
		if (!req.user) {
			return res.status(401).json({ message: "Usuario no autenticado" });
		}
		if (!allowedRoles.includes(req.user.role)) {
			return res
				.status(403)
				.json({ message: "No tiene permisos para realizar esta acción" });
		}
		next();
	};
}

export { authorizeRoles, verifyToken };
