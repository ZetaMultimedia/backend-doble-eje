import { NextFunction, Request, Response } from "express";

type ErrorBody = { status: number; message: string };

const ERROR_MAP: Record<string, ErrorBody> = {
	"INVALID-PAGINATION": { status: 400, message: "Parámetros incorrectos" },
	"USER-NOT-FOUND": { status: 404, message: "Usuario no encontrado" },
};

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
	}

	const message =
		err instanceof Error && err.message
			? "Error interno del servidor"
			: "Error interno del servidor";
	return res.status(500).json({ message });
}
