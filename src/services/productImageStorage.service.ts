import { randomUUID } from "node:crypto";
import type { UploadApiResponse } from "cloudinary";
import { cloudinary, productImageUploadConfig } from "../config/cloudinary.js";

interface StoredProductImage {
	url: string;
	public_id: string;
}

function uploadProductImage(buffer: Buffer): Promise<StoredProductImage> {
	return new Promise((resolve, reject) => {
		const stream = cloudinary.uploader.upload_stream(
			{
				folder: productImageUploadConfig.folder,
				public_id: randomUUID(),
				resource_type: "image",
				type: "upload",
				overwrite: false,
			},
			(error, result?: UploadApiResponse) => {
				if (error || !result) return reject(new Error("PRODUCT-IMAGE-STORAGE-UNAVAILABLE"));
				resolve({ url: result.secure_url, public_id: result.public_id });
			},
		);
		stream.end(buffer);
	});
}

async function removeProductImage(publicId: string) {
	const result = await cloudinary.uploader.destroy(publicId, {
		resource_type: "image",
		type: "upload",
		invalidate: true,
	});
	if (result.result !== "ok" && result.result !== "not found") {
		throw new Error("PRODUCT-IMAGE-STORAGE-UNAVAILABLE");
	}
}

const productImageStorage = { upload: uploadProductImage, remove: removeProductImage };

export type { StoredProductImage };
export { productImageStorage };
