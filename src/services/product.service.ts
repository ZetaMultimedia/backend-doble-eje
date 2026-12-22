import { QueryFilter, SortOrder } from "mongoose";
import { CategoryModel } from "../models/category.model.js";
import { Product, ProductModel } from "../models/product.model.js";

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
		const [items, total, featuredTotal, hiddenTotal] = await Promise.all([
			ProductModel.find(filter)
				.populate("category_id", "name")
				.populate("subcategory_id", "name")
				.sort(sort)
				.skip(skip)
				.limit(limit),
			ProductModel.countDocuments(filter),
			ProductModel.countDocuments({ ...filter, featured: true }),
			ProductModel.countDocuments({ ...filter, hidden: true }),
		]);
		return { items, total, featuredTotal, hiddenTotal };
	},
	findById: async (id: string) => {
		return await ProductModel.findById(id)
			.populate("category_id", "name")
			.populate("subcategory_id", "name");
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
			{ active: false },
			{ new: true },
		);
	},
	permanentDelete: async (id: string) => {
		return await ProductModel.findOneAndDelete({ _id: id, active: false });
	},
	// Undoes reserveStock when the order can't be completed.
	releaseStock: async (id: string, quantity: number) => {
		return await ProductModel.updateOne({ _id: id }, { $inc: { stock: quantity } });
	},
	reserveStock: async (id: string, quantity: number) => {
		return await ProductModel.findOneAndUpdate(
			{ _id: id, active: true, stock: { $gte: quantity } },
			{ $inc: { stock: -quantity } },
			{ new: true },
		);
	},
	categoryExists: async (id: string) => {
		return Boolean(await CategoryModel.exists({ _id: id, isActive: true }));
	},
	// An active subcategory (a category with a parent).
	findActiveSubcategory: async (id: string) => {
		return await CategoryModel.findOne({ _id: id, isActive: true, parent_id: { $ne: null } });
	},
};

export type { NewProduct, ProductChanges };
