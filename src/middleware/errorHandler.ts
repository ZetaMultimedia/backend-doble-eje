import { NextFunction, Request, Response } from "express";

type ErrorBody = { status: number; message: string };

const ERROR_MAP: Record<string, ErrorBody> = {
	"NOT-FOUND": { status: 404, message: "Recurso no encontrado" },
	"INVALID-PAGINATION": { status: 400, message: "Parámetros incorrectos" },
	"INVALID-USER-ID": { status: 400, message: "El id de usuario no es válido" },
	"USER-NOT-FOUND": { status: 404, message: "Usuario no encontrado" },
	"EMAIL-ALREADY-IN-USE": { status: 409, message: "El email ya está en uso" },
	"CANNOT-DELETE-SELF": {
		status: 400,
		message: "No podés eliminar tu propio usuario",
	},
	"CANNOT-DELETE-MASTER-ADMIN": {
		status: 400,
		message: "No se puede eliminar una cuenta Master Admin",
	},
	"INVALID-PASSWORD": {
		status: 401,
		message: "La contraseña es incorrecta",
	},
	"USER-HAS-REFERENCES": {
		status: 409,
		message: "No se puede eliminar el usuario porque conserva pedidos o ubicaciones asociadas",
	},
	"CANNOT-DEACTIVATE-MASTER-ADMIN": {
		status: 400,
		message: "No se puede desactivar una cuenta Master Admin",
	},
	"USER-ALREADY-INACTIVE": {
		status: 409,
		message: "El usuario ya está inactivo",
	},
	"CANNOT-DEACTIVATE-SELF": {
		status: 400,
		message: "No podés desactivar tu propio usuario",
	},
	"CANNOT-DEMOTE-SELF": {
		status: 400,
		message: "No podés cambiar tu propio rol de Master Admin",
	},
	"CANNOT-DEMOTE-MASTER-ADMIN": {
		status: 400,
		message: "No se puede degradar una cuenta Master Admin",
	},
	"ROLE-NOT-ASSIGNABLE": {
		status: 400,
		message: "No se puede asignar el rol Master Admin",
	},
};

function isMongoDuplicateError(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		(error as { code?: unknown }).code === 11000
	);
}

export function errorHandler(
	err: unknown,
	_req: Request,
	res: Response,
	_next: NextFunction,
) {
	if (err instanceof Error) {
		const mapped = ERROR_MAP[err.message];
		if (mapped) {
			return res.status(mapped.status).json({ message: mapped.message });
		}
		if (err.message === "Origen no permitido por CORS") {
			return res.status(403).json({ message: err.message });
		}
		if (err.name === "CastError" || err.name === "ValidationError") {
			return res.status(400).json({ message: "Datos inválidos" });
		}
	}
	if (isMongoDuplicateError(err)) {
		return res.status(409).json({ message: "El email ya está en uso" });
	}

	const message =
		err instanceof Error && err.message
			? "Error interno del servidor"
			: "Error interno del servidor";
	return res.status(500).json({ message });
}
