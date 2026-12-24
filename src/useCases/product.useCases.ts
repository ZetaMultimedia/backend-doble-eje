import { KitModel } from "../models/kit.model.js";
import { authUseCases } from "./auth.useCases.js";
import { productSubcategoryId, ruleSubcategoryIds, toId } from "../utils/compatibility.js";
import { isValidObjectId, SortOrder, Types } from "mongoose";
import { CURRENCY, ProductImage } from "../models/product.model.js";
import {
	productServices,
	ProductChanges,
} from "../services/product.service.js";
import { productImageStorage } from "../services/productImageStorage.service.js";
import { productImageUploadConfig } from "../config/cloudinary.js";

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
	inactiveOnly?: boolean;
	subcategory?: string;
}

interface CompatibleQuery {
	page: number;
	limit: number;
	kitId?: string;
}

interface TopSellingQuery {
	limit: number;
}

interface ProductInput {
	name: string;
	description: string;
	price: number;
	currency?: CURRENCY;
	stock: number;
	active?: boolean;
	featured?: boolean;
	hidden?: boolean;
	category_id: string;
	// null removes the subcategory.
	subcategory_id?: string | null;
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

// The subcategory must be active and belong to the product's category.
async function assertSubcategory(subcategoryId: string, categoryId: string) {
	const subcategory = await productServices.findActiveSubcategory(subcategoryId);
	if (!subcategory || String(subcategory.parent_id) !== String(categoryId)) {
		throw new Error("SUBCATEGORY-INVALID");
	}
}

export const productUseCases = {
	uploadImage: async (id: string, buffer: Buffer) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		const product = await productServices.findById(id);
		if (!product) throw new Error("PRODUCT-NOT-FOUND");
		if (product.images.length >= productImageUploadConfig.maxFiles) throw new Error("PRODUCT-IMAGE-LIMIT-REACHED");

		const image = await productImageStorage.upload(buffer);
		try {
			const updated = await productServices.addImage(id, image);
			if (!updated) throw new Error("PRODUCT-NOT-FOUND");
			return updated;
		} catch (error) {
			await productImageStorage.remove(image.public_id).catch(() => undefined);
			throw error;
		}
	},
	removeImage: async (id: string, publicId: string) => {
		if (!isValidObjectId(id) || !publicId.trim()) throw new Error("PRODUCT-NOT-FOUND");
		const product = await productServices.findById(id);
		const image = product?.images.find((entry) => entry.public_id === publicId);
		if (!image) throw new Error("PRODUCT-IMAGE-NOT-FOUND");
		const updated = await productServices.removeImage(id, publicId);
		if (!updated) throw new Error("PRODUCT-IMAGE-NOT-FOUND");
		await productImageStorage.remove(image.public_id);
		return updated;
	},
	// Public catalog: only active products. The admin panel can include the
	// inactive ones (the controller only allows it for admins).
	list: async ({ page, limit, category, search, sort, includeInactive, inactiveOnly, subcategory }: ListQuery) => {
		const filter: Record<string, unknown> = inactiveOnly
			? { active: false }
			: includeInactive
				? {}
				: {
						active: true,
						// Older products may predate the `hidden` field. Treat a
						// missing value as visible, matching the schema default.
						$or: [{ hidden: false }, { hidden: { $exists: false } }],
					};
		if (category) filter.category_id = category;
		if (subcategory) filter.subcategory_id = subcategory;
		if (search) filter.name = { $regex: escapeRegex(search), $options: "i" };

		const { items, total, featuredTotal, hiddenTotal } = await productServices.list({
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
			featuredTotal,
			hiddenTotal,
		};
	},
	topSelling: async ({ limit }: TopSellingQuery = { limit: 10 }) => ({
		items: await productServices.topSelling(limit),
	}),
	getById: async (id: string, includeInactive = false) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		const product = await productServices.findById(id);
		if (!product || ((!product.active || product.hidden) && !includeInactive)) {
			throw new Error("PRODUCT-NOT-FOUND");
		}
		return product;
	},
	create: async (input: ProductInput, userId: string) => {
		await assertCategory(input.category_id);
		if (input.subcategory_id) await assertSubcategory(input.subcategory_id, input.category_id);
		return await productServices.create({
			name: input.name,
			description: input.description,
			price: input.price,
			currency: input.currency ?? CURRENCY.ARS,
			stock: input.stock,
			active: input.active ?? false,
			featured: input.featured ?? false,
			hidden: input.hidden ?? false,
			category_id: new Types.ObjectId(input.category_id),
			subcategory_id: input.subcategory_id ? new Types.ObjectId(input.subcategory_id) : null,
			createdBy_id: new Types.ObjectId(userId),
			images: input.images ?? [],
		});
	},
	update: async (id: string, input: Partial<ProductInput>) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		if (input.category_id) await assertCategory(input.category_id);

		const { category_id, subcategory_id, ...rest } = input;
		const changes: ProductChanges = { ...rest };
		if (category_id) changes.category_id = new Types.ObjectId(category_id);

		// The subcategory always has to match the final category.
		if (subcategory_id !== undefined || category_id) {
			const current = await productServices.findById(id);
			if (!current) throw new Error("PRODUCT-NOT-FOUND");
			const finalCategory = category_id ?? toId(current.category_id);
			if (subcategory_id) {
				await assertSubcategory(subcategory_id, finalCategory as string);
				changes.subcategory_id = new Types.ObjectId(subcategory_id);
			} else if (subcategory_id === null) {
				changes.subcategory_id = null;
			} else if (current.subcategory_id) {
				// Moved to another category: keep the subcategory only if it still fits.
				const keeps = await productServices.findActiveSubcategory(toId(current.subcategory_id) as string);
				if (!keeps || String(keeps.parent_id) !== String(finalCategory)) changes.subcategory_id = null;
			}
		}

		const product = await productServices.update(id, changes);
		if (!product) throw new Error("PRODUCT-NOT-FOUND");
		return product;
	},
	duplicate: async (id: string, userId: string) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		const source = await productServices.findById(id);
		if (!source) throw new Error("PRODUCT-NOT-FOUND");
		return await productServices.create({
			name: `${source.name} (copia)`,
			description: source.description,
			price: source.price,
			currency: source.currency,
			stock: source.stock,
			active: false,
			featured: false,
			hidden: false,
			category_id: new Types.ObjectId(toId(source.category_id) as string),
			subcategory_id: source.subcategory_id ? new Types.ObjectId(toId(source.subcategory_id) as string) : null,
			createdBy_id: new Types.ObjectId(userId),
			images: source.images,
		});
	},
	// Products that can go in the same kit as this one (40 - endpoint/compatibility):
	// the active kit rules that mention its subcategory give the compatible
	// subcategories, and the answer lists the active products in them.
	compatible: async (id: string, { page, limit, kitId }: CompatibleQuery) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		const product = await productServices.findById(id);
		if (!product || !product.active) throw new Error("PRODUCT-NOT-FOUND");

		const subcategoryId = productSubcategoryId(product);
		const categoryId = toId(product.category_id);
		const hasExplicitSubcategory = Boolean(toId(product.subcategory_id));
		const isGeneralDefault =
			!hasExplicitSubcategory &&
			typeof product.category_id === "object" &&
			product.category_id &&
			String((product.category_id as { name?: unknown }).name ?? "").trim().toLowerCase() === "general";
		const kitFilter: Record<string, unknown> = { active: true };
		if (kitId) {
			if (!isValidObjectId(kitId)) throw new Error("KIT-NOT-FOUND");
			kitFilter._id = kitId;
		}
		const kits = isGeneralDefault
			? []
			: (await KitModel.find(kitFilter).sort({ name: 1 })).filter((kit) =>
				ruleSubcategoryIds(kit.compatibility).includes(subcategoryId as string),
			);
		if (kitId && kits.length === 0) throw new Error("KIT-NOT-FOUND");

		const subcategories = isGeneralDefault && categoryId
			? [categoryId]
			: [...new Set(kits.flatMap((kit) => ruleSubcategoryIds(kit.compatibility)))];
		const empty = { items: [], page, limit, total: 0, totalPages: 0 };
		const base = {
			product: { _id: product._id, name: product.name, subcategory_id: subcategoryId },
			kits: kits.map((kit) => ({ _id: kit._id, name: kit.name })),
			subcategories,
		};
		if (subcategories.length === 0) return { ...base, ...empty };

		const objectIds = subcategories.map((value) => new Types.ObjectId(value));
		const { items, total } = await productServices.list({
			filter: {
				_id: { $ne: product._id },
				active: true,
				$or: [
					{ subcategory_id: { $in: objectIds } },
					// Products without subcategory compete in their category.
					{ subcategory_id: null, category_id: { $in: objectIds } },
				],
			},
			sort: { name: 1 },
			skip: (page - 1) * limit,
			limit,
		});
		return { ...base, items, page, limit, total, totalPages: Math.ceil(total / limit) };
	},
	// Soft delete: old orders keep referencing the product.
	remove: async (id: string, requesterId: string) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		const product = await productServices.deactivate(id, requesterId);
		if (!product) throw new Error("PRODUCT-NOT-FOUND");
	},
	permanentDelete: async (id: string, password: string, userId: string) => {
		if (!isValidObjectId(id)) throw new Error("PRODUCT-NOT-FOUND");
		await authUseCases.verifyCurrentPassword(userId, password);
		const references = await productServices.countReferences(id);
		if (references > 0) {
			await productServices.deactivate(id, userId);
			return { deferred: true };
		}
		const product = await productServices.permanentDelete(id);
		if (!product) throw new Error("PRODUCT-MUST-BE-INACTIVE");
		return { deferred: false, product };
	},
};
