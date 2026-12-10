import { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { MAX_IMAGE_SIZE_MB } from "../config/cloudinary.js";

type ErrorBody = { status: number; message: string };

const ERROR_MAP: Record<string, ErrorBody> = {
	"INVALID-PAGINATION": { status: 400, message: "Parámetros incorrectos" },
	"INVALID-USER-ID": { status: 400, message: "El id de usuario no es válido" },
	"USER-NOT-FOUND": { status: 404, message: "Usuario no encontrado" },
	"EMAIL-ALREADY-IN-USE": { status: 409, message: "El email ya está en uso" },
	"CANNOT-DELETE-SELF": {
		status: 400,
		message: "No podés eliminar tu propio usuario",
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
	"PRODUCT-NOT-FOUND": { status: 404, message: "Producto no encontrado" },
	"INVALID-IMAGE-FORMAT": {
		status: 400,
		message: "Formato no permitido. Solo se aceptan imágenes JPG, PNG o WebP",
	},
	"IMAGE-REQUIRED": { status: 400, message: "Tenés que enviar una imagen" },
	"IMAGE-LIMIT-REACHED": {
		status: 400,
		message: "Un producto no puede tener más de 10 imágenes",
	},
	"IMAGE-NOT-FOUND": {
		status: 404,
		message: "La imagen no existe en este producto",
	},
	"IMAGE-UPLOAD-FAILED": {
		status: 502,
		message: "No se pudo subir la imagen. Intentá de nuevo",
	},
	"IMAGE-DELETE-FAILED": {
		status: 502,
		message: "No se pudo eliminar la imagen. Intentá de nuevo",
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
function multerMessage(error: MulterError) {
	switch (error.code) {
		case "LIMIT_FILE_SIZE":
			return `La imagen supera el tamaño máximo de ${MAX_IMAGE_SIZE_MB} MB`;
		case "LIMIT_FILE_COUNT":
		case "LIMIT_UNEXPECTED_FILE":
			return 'Demasiados archivos o campo incorrecto (usá "images" o "image")';
		default:
			return "No se pudo procesar el archivo";
	}
}

export function errorHandler(
	err: unknown,
	_req: Request,
	res: Response,
	_next: NextFunction,
) {
	if (err instanceof MulterError) {
		return res.status(400).json({ message: multerMessage(err) });
	}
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
