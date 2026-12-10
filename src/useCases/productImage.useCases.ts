import { isValidObjectId } from "mongoose";
import type { ProductImage } from "../models/product.model.js";
import { imageServices } from "../services/image.service.js";
import { productServices } from "../services/product.service.js";

const MAX_IMAGES_PER_PRODUCT = 10;

async function findProduct(id: string) {
	if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
	const product = await productServices.findById(id);
	if (!product) throw new Error("PRODUCT-NOT-FOUND");
	return product;
}

async function discard(images: ProductImage[]) {
	await Promise.allSettled(
		images.map((image) => imageServices.remove(image.public_id)),
	);
}

async function uploadAll(files: Express.Multer.File[]) {
	const results = await Promise.allSettled(
		files.map((file) => imageServices.upload(file.buffer)),
	);
	const uploaded = results
		.filter(
			(result): result is PromiseFulfilledResult<ProductImage> =>
				result.status === "fulfilled",
		)
		.map((result) => result.value);
	if (uploaded.length !== files.length) {
		await discard(uploaded);
		throw new Error("IMAGE-UPLOAD-FAILED");
	}
	return uploaded;
}

function assertHasImage(images: ProductImage[], publicId: string) {
	if (!images.some((image) => image.public_id === publicId)) {
		throw new Error("IMAGE-NOT-FOUND");
	}
}

export const productImageUseCases = {
	add: async (id: string, files: Express.Multer.File[]) => {
		const product = await findProduct(id);
		if (product.images.length + files.length > MAX_IMAGES_PER_PRODUCT) {
			throw new Error("IMAGE-LIMIT-REACHED");
		}
		const uploaded = await uploadAll(files);
		try {
			const updated = await productServices.addImages(id, uploaded);
			if (!updated) throw new Error("PRODUCT-NOT-FOUND");
			return updated;
		} catch (error) {
			await discard(uploaded);
			throw error;
		}
	},
	replace: async (id: string, publicId: string, file: Express.Multer.File) => {
		const product = await findProduct(id);
		assertHasImage(product.images, publicId);

		const newImage = (await uploadAll([file]))[0]!;
		let updated;
		try {
			updated = await productServices.replaceImage(id, publicId, newImage);
			if (!updated) throw new Error("IMAGE-NOT-FOUND");
		} catch (error) {
			await discard([newImage]);
			throw error;
		}
		await imageServices
			.remove(publicId)
			.catch((error) => console.error("Replaced image not deleted", publicId, error));
		return updated;
	},
	remove: async (id: string, publicId: string) => {
		const product = await findProduct(id);
		assertHasImage(product.images, publicId);

		await imageServices.remove(publicId);
		const updated = await productServices.removeImage(id, publicId);
		if (!updated) throw new Error("PRODUCT-NOT-FOUND");
		return updated;
	},
};