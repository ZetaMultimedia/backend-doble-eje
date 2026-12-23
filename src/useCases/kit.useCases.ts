import { isValidObjectId, Types } from "mongoose";
import { CategoryModel } from "../models/category.model.js";
import { Kit, KitCompatibilityRule, KitModel } from "../models/kit.model.js";
import { productServices } from "../services/product.service.js";
import { productSubcategoryId, ruleSubcategoryIds, toId } from "../utils/compatibility.js";

interface RequestedComponent {
	product_id: string;
	quantity: number;
}

interface RequestedKit {
	kit_id?: string;
	rule_id?: string;
	quantity?: number;
	components: RequestedComponent[];
}

interface ValidationError {
	code: string;
	message: string;
	product_id?: string;
	subcategory_id?: string;
}

interface ValidationResult {
	valid: boolean;
	components: {
		product_id: string;
		name: string;
		quantity: number;
		unit_price: number;
		subtotal: number;
		subcategory_id: string | null;
		category_id: string | null;
		category_name: string | null;
		subcategory_name: string | null;
	}[];
	total: number;
	currency: string | null;
	quantity: number;
	errors: ValidationError[];
	kit_name?: string;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

interface RuleInput {
	requiredSubcategoryIds?: string[];
	allowedSubcategoryIds?: string[];
	combinations?: { subcategoryIds: string[]; quantity?: number }[];
}

interface KitInput {
	name?: string;
	compatibility?: RuleInput;
	active?: boolean;
}

// Subcategory names for the panel and Page/Kit.
const POPULATE = ["requiredSubcategoryIds", "allowedSubcategoryIds", "combinations.subcategoryIds"].map(
	(path) => ({ path: `compatibility.${path}`, select: "name parent_id isActive" }),
);

const unique = (ids: string[] = []) => [...new Set(ids)];

// Every id must be an active subcategory. When the rule lists allowed
// subcategories, the required ones and the ones in combinations are allowed
// too (otherwise validate() would reject them).
async function normalizeRule(rule: RuleInput): Promise<KitCompatibilityRule> {
	const required = unique(rule.requiredSubcategoryIds);
	const combinations = (rule.combinations ?? []).map((combination) => ({
		subcategoryIds: unique(combination.subcategoryIds).map((id) => new Types.ObjectId(id)),
		quantity: combination.quantity ?? 1,
	}));
	let allowed = unique(rule.allowedSubcategoryIds);
	if (allowed.length > 0) {
		allowed = unique([...allowed, ...required, ...combinations.flatMap((c) => c.subcategoryIds.map(String))]);
	}

	const normalized: KitCompatibilityRule = {
		requiredSubcategoryIds: required.map((id) => new Types.ObjectId(id)),
		allowedSubcategoryIds: allowed.map((id) => new Types.ObjectId(id)),
		combinations,
	};
	const ids = ruleSubcategoryIds(normalized);
	if (ids.length === 0) throw new Error("KIT-EMPTY-RULE");

	const found = await CategoryModel.countDocuments({
		_id: { $in: ids },
		isActive: true,
		parent_id: { $ne: null },
	});
	if (found !== ids.length) throw new Error("KIT-INVALID-SUBCATEGORY");
	return normalized;
}

function normalizeIds(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.map((item) => typeof item === "object" && item !== null && "_id" in item
		? String((item as { _id: unknown })._id)
		: String(item));
}

export const kitUseCases = {
	// Public: active kit rules (Page/Kit). Admins can include the inactive ones.
	list: async (includeInactive = false) => {
		return await KitModel.find(includeInactive ? {} : { active: true }).sort({ name: 1 }).populate(POPULATE);
	},

	getById: async (id: string, canSeeInactive = false) => {
		if (!isValidObjectId(id)) throw new Error("KIT-NOT-FOUND");
		const kit = await KitModel.findById(id).populate(POPULATE);
		if (!kit || (!kit.active && !canSeeInactive)) throw new Error("KIT-NOT-FOUND");
		return kit;
	},

	create: async (input: Required<Pick<KitInput, "name" | "compatibility">> & KitInput) => {
		const kit = await KitModel.create({
			name: input.name,
			active: input.active ?? true,
			compatibility: await normalizeRule(input.compatibility),
		});
		return await KitModel.findById(kit._id).populate(POPULATE);
	},

	update: async (id: string, input: KitInput) => {
		if (!isValidObjectId(id)) throw new Error("KIT-NOT-FOUND");
		const changes: Partial<Kit> = {};
		if (input.name !== undefined) changes.name = input.name;
		if (input.active !== undefined) changes.active = input.active;
		if (input.compatibility !== undefined) changes.compatibility = await normalizeRule(input.compatibility);
		const kit = await KitModel.findByIdAndUpdate(id, changes, { returnDocument: "after", runValidators: true }).populate(
			POPULATE,
		);
		if (!kit) throw new Error("KIT-NOT-FOUND");
		return kit;
	},

	// Soft delete: orders keep a snapshot that points to the kit.
	deactivate: async (id: string) => {
		if (!isValidObjectId(id)) throw new Error("KIT-NOT-FOUND");
		const kit = await KitModel.findByIdAndUpdate(id, { active: false }, { returnDocument: "after" });
		if (!kit) throw new Error("KIT-NOT-FOUND");
		return kit;
	},

	validate: async (input: RequestedKit): Promise<ValidationResult> => {
		const errors: ValidationError[] = [];
		const kitQuantity = input.quantity ?? 1;
		const components: ValidationResult["components"] = [];

		if (!Number.isInteger(kitQuantity) || kitQuantity < 1 || kitQuantity > 100) {
			errors.push({ code: "INVALID-QUANTITY", message: "Cantidad de kits inválida" });
		}
		if (!Array.isArray(input.components) || input.components.length === 0 || input.components.length > 50) {
			errors.push({ code: "INVALID-COMPONENTS", message: "El kit debe tener entre 1 y 50 componentes" });
		}

		const seen = new Set<string>();
		const subtotalQuantities = new Map<string, number>();
		for (const line of input.components ?? []) {
			if (!line || typeof line !== "object" || !isValidObjectId(line.product_id)) {
				errors.push({ code: "INVALID-PRODUCT", message: "Id de producto inválido" });
				continue;
			}
			if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 1000) {
				errors.push({ code: "INVALID-COMPONENT-QUANTITY", message: "Cantidad de componente inválida", product_id: line.product_id });
				continue;
			}
			if (seen.has(line.product_id)) {
				errors.push({ code: "DUPLICATE-PRODUCT", message: "El producto está repetido en el kit", product_id: line.product_id });
				continue;
			}
			seen.add(line.product_id);
			subtotalQuantities.set(line.product_id, line.quantity);
		}

		let currency: string | null = null;
		const subcategoryIds = new Set<string>();
		for (const [productId, componentQuantity] of subtotalQuantities) {
			const product = await productServices.findById(productId);
			if (!product || !product.active) {
				errors.push({ code: "PRODUCT-INACTIVE", message: "El producto no está disponible", product_id: productId });
				continue;
			}

			const requiredQuantity = componentQuantity * kitQuantity;
			if (requiredQuantity > product.stock) {
				errors.push({ code: "INSUFFICIENT-STOCK", message: "Stock insuficiente", product_id: productId });
			}
			if (currency && currency !== product.currency) {
				errors.push({ code: "MIXED-CURRENCIES", message: "Los componentes deben tener la misma moneda", product_id: productId });
			}
			currency ??= product.currency;

			// category_id comes populated ({ _id, name }): read its id, not the object.
			const subcategoryId = productSubcategoryId(product) as string;
			subcategoryIds.add(subcategoryId);

			components.push({
				product_id: productId,
				name: product.name,
				quantity: requiredQuantity,
				unit_price: product.price,
				subtotal: round2(product.price * requiredQuantity),
				subcategory_id: subcategoryId,
				category_id: toId(product.category_id),
				category_name: typeof product.category_id === "object" && product.category_id && "name" in product.category_id
					? String((product.category_id as { name?: unknown }).name ?? "")
					: null,
				subcategory_name: typeof product.subcategory_id === "object" && product.subcategory_id && "name" in product.subcategory_id
					? String((product.subcategory_id as { name?: unknown }).name ?? "")
					: null,
			});
		}

		const kitId = input.kit_id ?? input.rule_id;
		let kit: Kit | null = null;
		if (kitId) {
			if (!isValidObjectId(kitId)) {
				errors.push({ code: "INVALID-KIT", message: "Id de kit inválido" });
			} else {
				kit = await KitModel.findById(kitId) as Kit | null;
				if (!kit || !kit.active) {
					errors.push({ code: "KIT-INACTIVE", message: "El kit no está disponible" });
				}
			}
		}

		const compatibility = kit?.compatibility as
			| (Record<string, unknown> & {
					requiredSubcategoryIds?: unknown;
					requiredSubcategories?: unknown;
					required_subcategory_ids?: unknown;
					allowedSubcategoryIds?: unknown;
					allowedSubcategories?: unknown;
					combinations?: unknown;
			  })
			| undefined;
		if (compatibility) {
			const required = normalizeIds(
				compatibility.requiredSubcategoryIds ??
					compatibility.requiredSubcategories ??
					compatibility.required_subcategory_ids,
			);
			for (const subcategoryId of required) {
				if (!subcategoryIds.has(subcategoryId)) {
					errors.push({
						code: "MISSING-SUBCATEGORY",
						message: "Falta una subcategoría requerida",
						subcategory_id: subcategoryId,
					});
				}
			}

			const allowed = normalizeIds(
				compatibility.allowedSubcategoryIds ?? compatibility.allowedSubcategories,
			);
			if (allowed.length > 0) {
				for (const subcategoryId of subcategoryIds) {
					if (!allowed.includes(subcategoryId)) {
						errors.push({
							code: "INVALID-SUBCATEGORY",
							message: "La subcategoría no es compatible con este kit",
							subcategory_id: subcategoryId,
						});
					}
				}
			}

			if (Array.isArray(compatibility.combinations)) {
				for (const rawCombination of compatibility.combinations as Record<string, unknown>[]) {
					const combinationIds = normalizeIds(
						rawCombination.subcategoryIds ?? rawCombination.subcategories,
					);
					const neededQuantity = Number(rawCombination.quantity ?? 1);
					for (const subcategoryId of combinationIds) {
						const matchingQuantity = components
							.filter((component) => component.subcategory_id === subcategoryId)
							.reduce((sum, component) => sum + component.quantity, 0);
						if (matchingQuantity < neededQuantity * kitQuantity) {
							errors.push({
								code: "MISSING-SUBCATEGORY",
								message: "Falta una combinación requerida",
								subcategory_id: subcategoryId,
							});
						}
					}
				}
			}
		}

		return {
			valid: errors.length === 0,
			components,
			total: round2(components.reduce((sum, component) => sum + component.subtotal, 0)),
			currency,
			quantity: kitQuantity,
			errors,
			kit_name: kit?.name,
		};
	},
};
