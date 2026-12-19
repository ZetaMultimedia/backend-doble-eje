import { NextFunction, Request, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import multer from "multer";
import { checkDeclaredType, getReceiptMaxBytes } from "../utils/receiptFile.js";

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const RECEIPT_FIELD = "receipt";

// Los límites son por usuario (las rutas están autenticadas); si no hay usuario, por IP.
function receiptKey(req: Request): string {
	return req.user ? `user:${req.user.id}` : ipKeyGenerator(req.ip ?? "");
}

// Subidas y eliminaciones: pocas por usuario.
function createReceiptWriteRateLimiter(
	limit = Number(process.env.RECEIPT_WRITE_RATE_LIMIT_MAX) || 10,
) {
	return rateLimit({
		windowMs: FIFTEEN_MINUTES,
		limit,
		keyGenerator: receiptKey,
		standardHeaders: "draft-8",
		legacyHeaders: false,
		message: { message: "Demasiadas operaciones con comprobantes. Probá de nuevo en unos minutos." },
	});
}

// Consultas: más holgado, un admin puede abrir muchos comprobantes seguidos.
function createReceiptReadRateLimiter(
	limit = Number(process.env.RECEIPT_READ_RATE_LIMIT_MAX) || 60,
) {
	return rateLimit({
		windowMs: FIFTEEN_MINUTES,
		limit,
		keyGenerator: receiptKey,
		standardHeaders: "draft-8",
		legacyHeaders: false,
		message: { message: "Demasiadas consultas de comprobantes. Probá de nuevo en unos minutos." },
	});
}

// El archivo queda en memoria (va directo a Cloudinary, no se escribe nada en disco)
// y el límite de tamaño corta la subida antes de recibirla completa.
const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: getReceiptMaxBytes(), files: 1, fields: 0, parts: 2 },
	fileFilter: (_req, file, callback) => {
		try {
			checkDeclaredType(file.originalname, file.mimetype);
			callback(null, true);
		} catch (error) {
			callback(error as Error);
		}
	},
});

const UPLOAD_ERRORS: Record<string, [number, string]> = {
	"RECEIPT-INVALID-TYPE": [415, "Tipo de archivo no permitido. Usá JPG, PNG, WEBP o PDF"],
	"RECEIPT-INVALID-EXTENSION": [415, "La extensión del archivo no coincide con un formato permitido"],
	LIMIT_FILE_SIZE: [413, "El archivo supera el tamaño máximo permitido"],
	LIMIT_UNEXPECTED_FILE: [400, `Enviá un solo archivo en el campo "${RECEIPT_FIELD}"`],
	LIMIT_FILE_COUNT: [400, `Enviá un solo archivo en el campo "${RECEIPT_FIELD}"`],
	LIMIT_FIELD_COUNT: [400, "La solicitud solo puede incluir el archivo"],
	LIMIT_PART_COUNT: [400, "La solicitud solo puede incluir el archivo"],
};

function uploadReceiptFile(req: Request, res: Response, next: NextFunction) {
	upload.single(RECEIPT_FIELD)(req, res, (error: unknown) => {
		if (!error) return next();

		const key =
			error instanceof multer.MulterError
				? error.code
				: error instanceof Error
					? error.message
					: "";
		const known = UPLOAD_ERRORS[key];
		if (known) return res.status(known[0]).json({ message: known[1] });
		return res.status(400).json({ message: "No se pudo leer el archivo enviado" });
	});
}

export { createReceiptReadRateLimiter, createReceiptWriteRateLimiter, uploadReceiptFile };