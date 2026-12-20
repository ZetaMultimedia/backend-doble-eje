import type { AppliesTo, DiscountType } from "../models/coupon.model.js";

// Cálculo del descuento sin acceso a la base: así se prueba con tests simples
// y lo puede reutilizar el pedido (endpoint/orders) con los mismos números.
export interface PricedProduct {
	id: string;
	categoryId: string;
	subcategoryId?: string;
	price: number;
}

export interface CartLine {
	product: PricedProduct;
	quantity: number;
}

// quantity = unidades del kit; cada componente indica sus unidades por kit.
export interface KitLine {
	quantity: number;
	components: CartLine[];
}

export interface DiscountRule {
	discountType: DiscountType;
	value: number;
	appliesTo: AppliesTo;
	productIds: string[];
	categoryIds: string[];
	subcategoryIds: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// Sin condiciones, el cupón aplica a todo el catálogo.
const isRestricted = (rule: DiscountRule) =>
	rule.productIds.length + rule.categoryIds.length + rule.subcategoryIds.length > 0;

function matches(rule: DiscountRule, product: PricedProduct) {
	return (
		rule.productIds.includes(product.id) ||
		rule.categoryIds.includes(product.categoryId) ||
		rule.subcategoryIds.includes(product.subcategoryId ?? "") ||
		rule.subcategoryIds.includes(product.categoryId)
	);
}

const lineTotal = (line: CartLine) => line.product.price * line.quantity;

export function priceCart(rule: DiscountRule, items: CartLine[], kits: KitLine[]) {
	const restricted = isRestricted(rule);
	let subtotal = 0;
	let eligible = 0;

	for (const item of items) {
		subtotal += lineTotal(item);
		if (!restricted || matches(rule, item.product)) eligible += lineTotal(item);
	}

	for (const kit of kits) {
		const kitSubtotal = kit.components.reduce((sum, line) => sum + lineTotal(line), 0) * kit.quantity;
		subtotal += kitSubtotal;
		if (!restricted) {
			eligible += kitSubtotal;
		} else if (rule.appliesTo === "kit") {
			// Kit completo: alcanza con que un componente cumpla la condición.
			if (kit.components.some((line) => matches(rule, line.product))) eligible += kitSubtotal;
		} else {
			// Solo componentes: se descuenta únicamente lo que cumple.
			for (const line of kit.components) {
				if (matches(rule, line.product)) eligible += lineTotal(line) * kit.quantity;
			}
		}
	}

	return { subtotal: round2(subtotal), eligible: round2(eligible) };
}

export function discountFor(rule: DiscountRule, eligible: number) {
	const raw = rule.discountType === "percentage" ? (eligible * rule.value) / 100 : Math.min(rule.value, eligible);
	return round2(raw);
}