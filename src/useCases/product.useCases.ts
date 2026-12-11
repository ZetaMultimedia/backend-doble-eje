import { isValidObjectId, SortOrder, Types } from "mongoose";
import { CURRENCY, ProductImage } from "../models/product.model.js";
import {
	productServices,
	ProductChanges,
} from "../services/product.service.js";

const SORTS: Record<string, Record<string, SortOrder>> = {
	newest: { createdAt: -1 },
	price_asc: { price: 1, createdAt: -1 },
	price_desc: { price: -1, createdAt: -1 },
	name: { name: 1 },
};

interface ListQuery {
	page: number;
	limit: number;
	category?: string;
	search?: string;
	sort?: string;
	includeInactive?: boolean;
}

interface ProductInput {
	name: string;
	description: string;
	price: number;
	currency?: CURRENCY;
	stock: number;
	active?: boolean;
	category_id: string;
	images?: ProductImage[];
}

function escapeRegex(text: string) {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function assertCategory(categoryId: string) {
	if (!(await productServices.categoryExists(categoryId))) {
		throw new Error("CATEGORY-NOT-FOUND");
	}
}

export const productUseCases = {
	// Public catalog: only active products. The admin panel can include the
	// inactive ones (the controller only allows it for admins).
	list: async ({ page, limit, category, search, sort, includeInactive }: ListQuery) => {
		const filter: Record<string, unknown> = includeInactive ? {} : { active: true };
		if (category) filter.category_id = category;
		if (search) filter.name = { $regex: escapeRegex(search), $options: "i" };

		const { items, total } = await productServices.list({
			filter,
			sort: SORTS[sort ?? "newest"] ?? SORTS.newest!,
			skip: (page - 1) * limit,
			limit,
		});
		return {
			items,
			page,
			limit,
			total,
			totalPages: Math.ceil(total / limit),
		};
	},
	getById: async (id: string, includeInactive = false) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		const product = await productServices.findById(id);
		if (!product || (!product.active && !includeInactive)) {
			throw new Error("PRODUCT-NOT-FOUND");
		}
		return product;
	},
	create: async (input: ProductInput, userId: string) => {
		await assertCategory(input.category_id);
		return await productServices.create({
			name: input.name,
			description: input.description,
			price: input.price,
			currency: input.currency ?? CURRENCY.ARS,
			stock: input.stock,
			active: input.active ?? false,
			category_id: new Types.ObjectId(input.category_id),
			createdBy_id: new Types.ObjectId(userId),
			images: input.images ?? [],
		});
	},
	update: async (id: string, input: Partial<ProductInput>) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		if (input.category_id) await assertCategory(input.category_id);

		const { category_id, ...rest } = input;
		const changes: ProductChanges = { ...rest };
		if (category_id) changes.category_id = new Types.ObjectId(category_id);

		const product = await productServices.update(id, changes);
		if (!product) throw new Error("PRODUCT-NOT-FOUND");
		return product;
	},
	// Soft delete: old orders keep referencing the product.
	remove: async (id: string) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		const product = await productServices.deactivate(id);
		if (!product) throw new Error("PRODUCT-NOT-FOUND");
	},
};
