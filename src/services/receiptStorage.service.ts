import { randomUUID } from "node:crypto";
import type { UploadApiResponse } from "cloudinary";
import { cloudinary } from "../config/cloudinary.js";
import type { ReceiptResourceType } from "../utils/receiptFile.js";
import { logReceiptError } from "../utils/receiptLogger.js";

interface StoredReceiptAsset {
	url: string;
	public_id: string;
	resource_type: ReceiptResourceType;
	format?: string;
}

interface ReceiptAssetRef {
	public_id: string;
	resource_type: ReceiptResourceType;
}

const FETCH_TIMEOUT_MS = 10_000;

// Cada ambiente escribe en su propia carpeta para que los archivos de desarrollo
// nunca se mezclen con los de producción. NODE_ENV es "production" en todos los
// deploys de Vercel, por eso CLOUDINARY_ENV_FOLDER permite usar otro nombre en preview o staging.
function getReceiptFolder(): string {
	const raw = process.env.CLOUDINARY_ENV_FOLDER || process.env.NODE_ENV || "development";
	const environment = raw.toLowerCase().replace(/[^a-z0-9_-]/g, "") || "development";
	return `doble-eje/${environment}/payment-receipts`;
}

function uploadReceipt(
	buffer: Buffer,
	resourceType: ReceiptResourceType,
): Promise<StoredReceiptAsset> {
	// Nombre aleatorio: el nombre original del archivo nunca se envía ni se guarda.
	// Los archivos raw conservan la extensión dentro del public_id; las imágenes no.
	const publicId = resourceType === "raw" ? `${randomUUID()}.pdf` : randomUUID();

	return new Promise((resolve, reject) => {
		const stream = cloudinary.uploader.upload_stream(
			{
				folder: getReceiptFolder(),
				public_id: publicId,
				resource_type: resourceType,
				// Los recursos "authenticated" no se pueden abrir sin una URL firmada.
				type: "authenticated",
				overwrite: false,
			},
			(error, result?: UploadApiResponse) => {
				if (error || !result) {
					logReceiptError("storage-upload-failed", error ?? new Error("empty response"));
					return reject(new Error("RECEIPT-STORAGE-UNAVAILABLE"));
				}
				resolve({
					url: result.secure_url,
					public_id: result.public_id,
					resource_type: resourceType,
					format: result.format,
				});
			},
		);
		stream.end(buffer);
	});
}

// El backend descarga el archivo con una URL firmada de corta duración y se lo envía
// al cliente. La URL firmada nunca sale del servidor.
async function fetchReceipt(asset: ReceiptAssetRef & { format?: string }): Promise<Buffer> {
	const signedUrl = cloudinary.url(asset.public_id, {
		resource_type: asset.resource_type,
		type: "authenticated",
		sign_url: true,
		secure: true,
		...(asset.resource_type === "image" && asset.format ? { format: asset.format } : {}),
	});

	try {
		const response = await fetch(signedUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
		if (!response.ok) throw new Error(`Cloudinary answered ${response.status}`);
		return Buffer.from(await response.arrayBuffer());
	} catch (error) {
		logReceiptError("storage-fetch-failed", error);
		throw new Error("RECEIPT-STORAGE-UNAVAILABLE");
	}
}

async function removeReceipt(asset: ReceiptAssetRef): Promise<void> {
	await cloudinary.uploader.destroy(asset.public_id, {
		resource_type: asset.resource_type,
		type: "authenticated",
		invalidate: true,
	});
}

const receiptStorage = {
	upload: uploadReceipt,
	fetch: fetchReceipt,
	remove: removeReceipt,
};

export type { ReceiptAssetRef, StoredReceiptAsset };
export { getReceiptFolder, receiptStorage };