import path from "node:path";
import { receiptUploadConfig } from "../config/cloudinary.js";

type ReceiptResourceType = "image" | "raw";

interface AllowedReceiptType {
	extensions: readonly string[];
	// Cloudinary entrega los PDF como archivos "raw" y las imágenes como "image".
	resourceType: ReceiptResourceType;
	// Extensión que se usa al devolver el archivo.
	downloadExtension: string;
}

interface UploadedReceiptFile {
	originalname: string;
	mimetype: string;
	size: number;
	buffer: Buffer;
}

interface ValidatedReceiptFile {
	mime: string;
	resourceType: ReceiptResourceType;
	size: number;
}

const ALLOWED_TYPES: Record<string, AllowedReceiptType> = {
	"image/jpeg": { extensions: [".jpg", ".jpeg"], resourceType: "image", downloadExtension: "jpg" },
	"image/png": { extensions: [".png"], resourceType: "image", downloadExtension: "png" },
	"image/webp": { extensions: [".webp"], resourceType: "image", downloadExtension: "webp" },
	"application/pdf": { extensions: [".pdf"], resourceType: "raw", downloadExtension: "pdf" },
};

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function getReceiptMaxBytes(): number {
	const value = Number(
		process.env.CLOUDINARY_RECEIPT_MAX_BYTES ??
			process.env.RECEIPT_MAX_BYTES,
	);
	return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX_BYTES;
}

function normalizeMime(mimetype: string): string {
	return (mimetype.split(";")[0] ?? "").trim().toLowerCase();
}

// El tipo MIME y el nombre vienen del cliente, así que no se confía en ellos por
// sí solos: los primeros bytes del archivo tienen que coincidir.
function sniffMime(buffer: Buffer): string | null {
	if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
		return "image/jpeg";
	}
	if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return "image/png";
	if (
		buffer.length >= 12 &&
		buffer.toString("ascii", 0, 4) === "RIFF" &&
		buffer.toString("ascii", 8, 12) === "WEBP"
	) {
		return "image/webp";
	}
	if (buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-") {
		return "application/pdf";
	}
	return null;
}

// Chequeo barato de lo que declaró el cliente. Se usa antes de leer el archivo completo.
function checkDeclaredType(originalName: string, mimetype: string): AllowedReceiptType {
	const mime = normalizeMime(mimetype);
	const type = ALLOWED_TYPES[mime];
	if (!type) throw new Error("RECEIPT-INVALID-TYPE");
	if (!receiptUploadConfig.mimeTypes.includes(mime)) throw new Error("RECEIPT-INVALID-TYPE");

	const extension = path.extname(originalName).toLowerCase();
	if (!type.extensions.includes(extension)) throw new Error("RECEIPT-INVALID-EXTENSION");
	return type;
}

function validateReceiptFile(file: UploadedReceiptFile): ValidatedReceiptFile {
	const type = checkDeclaredType(file.originalname, file.mimetype);
	const mime = normalizeMime(file.mimetype);

	if (file.buffer.length === 0) throw new Error("RECEIPT-EMPTY-FILE");
	if (file.buffer.length > getReceiptMaxBytes()) throw new Error("RECEIPT-FILE-TOO-LARGE");
	if (sniffMime(file.buffer) !== mime) throw new Error("RECEIPT-CONTENT-MISMATCH");

	return { mime, resourceType: type.resourceType, size: file.buffer.length };
}

// El pedido solo guarda el tipo MIME, así que el tipo de recurso de Cloudinary se
// deriva de él (los PDF son "raw", las imágenes son "image").
function resourceTypeForMime(mime: string): ReceiptResourceType {
	return ALLOWED_TYPES[mime]?.resourceType ?? "raw";
}

function extensionForMime(mime: string): string {
	return ALLOWED_TYPES[mime]?.downloadExtension ?? "bin";
}

export type { ReceiptResourceType, UploadedReceiptFile, ValidatedReceiptFile };
export {
	checkDeclaredType,
	extensionForMime,
	getReceiptMaxBytes,
	resourceTypeForMime,
	sniffMime,
	validateReceiptFile,
};