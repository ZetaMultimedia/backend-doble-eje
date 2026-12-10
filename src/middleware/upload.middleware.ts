import { NextFunction, Request, Response } from "express";
import multer from "multer";
import { MAX_IMAGE_SIZE_MB } from "../config/cloudinary.js";

const MAX_FILES_PER_REQUEST = 5;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

const upload = multer({
	storage: multer.memoryStorage(),
	limits: {
		fileSize: MAX_IMAGE_SIZE_MB * 1024 * 1024,
		files: MAX_FILES_PER_REQUEST,
	},
	fileFilter: (_req, file, cb) => {
		if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
			return cb(new Error("INVALID-IMAGE-FORMAT"));
		}
		cb(null, true);
	},
});

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);

function hasImageSignature(buffer: Buffer) {
	const isJpeg = buffer.subarray(0, 3).equals(JPEG_SIGNATURE);
	const isPng = buffer.subarray(0, 8).equals(PNG_SIGNATURE);
	const isWebp =
		buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
		buffer.subarray(8, 12).toString("ascii") === "WEBP";
	return isJpeg || isPng || isWebp;
}

function requireValidImages(req: Request, _res: Response, next: NextFunction) {
	const files = req.file ? [req.file] : Array.isArray(req.files) ? req.files : [];
	if (files.length === 0) return next(new Error("IMAGE-REQUIRED"));
	if (files.some((file) => !hasImageSignature(file.buffer))) {
		return next(new Error("INVALID-IMAGE-FORMAT"));
	}
	next();
}


const uploadImages = [upload.array("images", MAX_FILES_PER_REQUEST), requireValidImages];

const uploadSingleImage = [upload.single("image"), requireValidImages];

export { uploadImages, uploadSingleImage };