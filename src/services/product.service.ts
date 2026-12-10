import { QueryFilter, SortOrder } from "mongoose";
import { CategoryModel } from "../models/category.model.js";
import { Product, ProductImage, ProductModel } from "../models/product.model.js";

type NewProduct = Omit<Product, "createdAt" | "updatedAt">;
type ProductChanges = Partial<Omit<NewProduct, "createdBy_id">>;

interface ListOptions {
	filter: QueryFilter<Product>;
	sort: Record<string, SortOrder>;
	skip: number;
	limit: number;
}

export const productServices = {
	list: async ({ filter, sort, skip, limit }: ListOptions) => {
		const [items, total] = await Promise.all([
			ProductModel.find(filter)
				.populate("category_id", "name")
				.sort(sort)
				.skip(skip)
				.limit(limit),
			ProductModel.countDocuments(filter),
		]);
		return { items, total };
	},
	findById: async (id: string) => {
		return await ProductModel.findById(id).populate("category_id", "name");
	},
	create: async (product: NewProduct) => {
		return await ProductModel.create(product);
	},
	update: async (id: string, changes: ProductChanges) => {
		return await ProductModel.findByIdAndUpdate(id, changes, {
			new: true,
			runValidators: true,
		}).populate("category_id", "name");
	},
	deactivate: async (id: string) => {
		return await ProductModel.findByIdAndUpdate(
			id,
			{ active: false, images: [] },
			{ new: true },
		);
	},
	addImages: async (id: string, images: ProductImage[]) => {
		return await ProductModel.findByIdAndUpdate(
			id,
			{ $push: { images: { $each: images } } },
			{ new: true },
		).populate("category_id", "name");
	},
	replaceImage: async (id: string, publicId: string, image: ProductImage) => {
		return await ProductModel.findOneAndUpdate(
			{ _id: id, "images.public_id": publicId },
			{ $set: { "images.$": image } },
			{ new: true },
		).populate("category_id", "name");
	},
	removeImage: async (id: string, publicId: string) => {
		return await ProductModel.findByIdAndUpdate(
			id,
			{ $pull: { images: { public_id: publicId } } },
			{ new: true },
		).populate("category_id", "name");
	},
	categoryExists: async (id: string) => {
		return Boolean(await CategoryModel.exists({ _id: id, active: true }));
	},
};

export type { NewProduct, ProductChanges };
