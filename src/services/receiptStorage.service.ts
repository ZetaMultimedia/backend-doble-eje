import { randomUUID } from "node:crypto";
import type { UploadApiResponse } from "cloudinary";
import { cloudinary, getReceiptFolder, isCloudinaryConfigured } from "../config/cloudinary.js";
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

function uploadReceipt(
	buffer: Buffer,
	resourceType: ReceiptResourceType,
): Promise<StoredReceiptAsset> {
	// Nombre aleatorio: el nombre original del archivo nunca se envía ni se guarda.
	// Los archivos raw conservan la extensión dentro del public_id; las imágenes no.
	const publicId = resourceType === "raw" ? `${randomUUID()}.pdf` : randomUUID();
	if (!isCloudinaryConfigured()) return Promise.reject(new Error("RECEIPT-STORAGE-NOT-CONFIGURED"));

	return new Promise((resolve, reject) => {
		let stream;
		try {
			stream = cloudinary.uploader.upload_stream(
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
		} catch (error) {
			// The SDK can throw before calling back (bad configuration).
			logReceiptError("storage-upload-failed", error);
			return reject(new Error("RECEIPT-STORAGE-UNAVAILABLE"));
		}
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