import { QueryFilter, SortOrder } from "mongoose";
import { CategoryModel } from "../models/category.model.js";
import { Product, ProductModel } from "../models/product.model.js";
import { OrderModel, PAYMENT_STATUS } from "../models/order.model.js";
import { KitModel } from "../models/kit.model.js";
import { CouponModel } from "../models/coupon.model.js";

type NewProduct = Omit<
	Product,
	"createdAt" | "updatedAt" | "pendingDeletion" | "pendingDeletionRequestedAt" | "pendingDeletionRequestedBy" | "pendingDeletionReason"
>;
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
	topSelling: async (limit: number) =>
		OrderModel.aggregate<{ productId: string; units: number; orders: number }>([
			{ $match: { payment_status: PAYMENT_STATUS.APPROVED } },
			{ $unwind: "$items" },
			{
				$group: {
					_id: "$items.product_id",
					units: { $sum: "$items.quantity" },
					orders: { $addToSet: "$_id" },
				},
			},
			{
				$lookup: {
					from: ProductModel.collection.name,
					localField: "_id",
					foreignField: "_id",
					as: "product",
				},
			},
			{ $unwind: "$product" },
			{
				$match: {
					"product.active": true,
					$or: [{ "product.hidden": false }, { "product.hidden": { $exists: false } }],
				},
			},
			{ $sort: { units: -1, _id: 1 } },
			{ $limit: limit },
			{
				$project: {
					_id: 0,
					productId: { $toString: "$_id" },
					units: 1,
					orders: { $size: "$orders" },
				},
			},
		]),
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
			returnDocument: "after",
			runValidators: true,
		}).populate("category_id", "name");
	},
	addImage: async (id: string, image: Product["images"][number]) =>
		ProductModel.findByIdAndUpdate(id, { $push: { images: image } }, { returnDocument: "after", runValidators: true })
			.populate("category_id", "name"),
	removeImage: async (id: string, publicId: string) =>
		ProductModel.findOneAndUpdate(
			{ _id: id, "images.public_id": publicId },
			{ $pull: { images: { public_id: publicId } } },
			{ returnDocument: "after" },
		).populate("category_id", "name"),
	deactivate: async (id: string, requestedBy: string) => {
		return await ProductModel.findByIdAndUpdate(
			id,
			{
				active: false,
				pendingDeletion: true,
				pendingDeletionRequestedAt: new Date(),
				pendingDeletionRequestedBy: requestedBy,
				pendingDeletionReason: "Solicitud de eliminación administrativa",
			},
			{ returnDocument: "after" },
		);
	},
	permanentDelete: async (id: string) => {
		return await ProductModel.findOneAndDelete({ _id: id, active: false });
	},
	countReferences: async (id: string) => {
		const [orders, kits, coupons] = await Promise.all([
			OrderModel.countDocuments({ "items.product_id": id }),
			KitModel.countDocuments({ "components.product_id": id }),
			CouponModel.countDocuments({ productIds: id }),
		]);
		return orders + kits + coupons;
	},
	// Undoes reserveStock when the order can't be completed.
	releaseStock: async (id: string, quantity: number) => {
		return await ProductModel.updateOne({ _id: id }, { $inc: { stock: quantity } });
	},
	reserveStock: async (id: string, quantity: number) => {
		return await ProductModel.findOneAndUpdate(
			{ _id: id, active: true, stock: { $gte: quantity } },
			{ $inc: { stock: -quantity } },
			{ returnDocument: "after" },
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
