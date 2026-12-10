import type { UploadApiResponse } from "cloudinary";
import { cloudinary, CLOUDINARY_FOLDER } from "../config/cloudinary.js";
import type { ProductImage } from "../models/product.model.js";

function optimizedUrl(publicId: string) {
	return cloudinary.url(publicId, {
		secure: true,
		fetch_format: "auto",
		quality: "auto",
	});
}

function uploadStream(buffer: Buffer) {
	return new Promise<UploadApiResponse>((resolve, reject) => {
		const stream = cloudinary.uploader.upload_stream(
			{
				folder: CLOUDINARY_FOLDER,
				resource_type: "image",
				transformation: {
					width: 1600,
					height: 1600,
					crop: "limit",
					quality: "auto",
				},
			},
			(error, result) => {
				if (error || !result) return reject(error ?? new Error("EMPTY-RESULT"));
				resolve(result);
			},
		);
		stream.end(buffer);
	});
}

export const imageServices = {
	upload: async (buffer: Buffer): Promise<ProductImage> => {
		try {
			const result = await uploadStream(buffer);
			return {
				url: optimizedUrl(result.public_id),
				public_id: result.public_id,
			};
		} catch (error) {
			console.error("Cloudinary upload failed", error);
			throw new Error("IMAGE-UPLOAD-FAILED");
		}
	},
	
	remove: async (publicId: string) => {
		try {
			const { result } = await cloudinary.uploader.destroy(publicId, {
				invalidate: true,
			});
			if (result !== "ok" && result !== "not found") throw new Error(result);
		} catch (error) {
			console.error("Cloudinary delete failed", publicId, error);
		    throw new Error("IMAGE-DELETE-FAILED");
		}
	},
};