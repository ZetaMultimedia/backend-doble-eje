import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { productImageUploadConfig } from "../config/cloudinary.js";

const IMAGE_FIELD = "image";
const ALLOWED_MIME_TYPES = new Set(productImageUploadConfig.mimeTypes);

function sniffImage(buffer: Buffer, mime: string) {
	if (mime === "image/jpeg") return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
	if (mime === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
	if (mime === "image/webp") {
		return buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
	}
	return false;
}

const upload = multer({
	storage: multer.memoryStorage(),
	limits: {
		fileSize: productImageUploadConfig.maxBytes,
		files: 1,
		fields: 0,
		parts: 2,
	},
	fileFilter: (_req, file, callback) => {
		if (!ALLOWED_MIME_TYPES.has(file.mimetype.split(";")[0]?.trim().toLowerCase() ?? "")) {
			return callback(new Error("PRODUCT-IMAGE-INVALID-TYPE"));
		}
		callback(null, true);
	},
});

function uploadProductImage(req: Request, res: Response, next: NextFunction) {
	upload.single(IMAGE_FIELD)(req, res, (error: unknown) => {
		if (!error) {
			const file = req.file;
			const mime = file?.mimetype.split(";")[0]?.trim().toLowerCase();
			if (!file || !mime || !sniffImage(file.buffer, mime)) {
				return res.status(400).json({ message: "La imagen enviada no es válida" });
			}
			file.mimetype = mime;
			return next();
		}
		const key = error instanceof multer.MulterError ? error.code : error instanceof Error ? error.message : "";
		if (key === "LIMIT_FILE_SIZE") {
			return res.status(413).json({ message: "La imagen supera el tamaño máximo permitido" });
		}
		if (key === "LIMIT_UNEXPECTED_FILE" || key === "LIMIT_FILE_COUNT" || key === "LIMIT_FIELD_COUNT" || key === "LIMIT_PART_COUNT") {
			return res.status(400).json({ message: `Enviá una sola imagen en el campo "${IMAGE_FIELD}"` });
		}
		if (key === "PRODUCT-IMAGE-INVALID-TYPE") {
			return res.status(415).json({ message: "Tipo de imagen no permitido. Usá JPG, PNG o WEBP" });
		}
		return res.status(400).json({ message: "No se pudo leer la imagen enviada" });
	});
}

export { uploadProductImage };
