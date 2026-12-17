import { isValidObjectId, Types } from "mongoose";
import { Kit, KitModel } from "../models/kit.model.js";
import { productServices } from "../services/product.service.js";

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
	}[];
	total: number;
	currency: string | null;
	quantity: number;
	errors: ValidationError[];
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function normalizeIds(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.map((item) => typeof item === "object" && item !== null && "_id" in item
		? String((item as { _id: unknown })._id)
		: String(item));
}

export const kitUseCases = {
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

			const rawProduct = product as typeof product & { subcategory_id?: Types.ObjectId | null };
			const subcategoryId = rawProduct.subcategory_id
				? String(rawProduct.subcategory_id)
				: String(product.category_id);
			subcategoryIds.add(subcategoryId);

			components.push({
				product_id: productId,
				name: product.name,
				quantity: requiredQuantity,
				unit_price: product.price,
				subtotal: round2(product.price * requiredQuantity),
				subcategory_id: subcategoryId,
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
						if (matchingQuantity < neededQuantity) {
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
		};
	},
};
