import { describe, expect, it } from "vitest";
import { discountFor, priceCart, type CartLine, type DiscountRule } from "../src/utils/couponPricing";

// Cálculo puro: no necesita base de datos.
const line = (id: string, categoryId: string, price: number, quantity = 1): CartLine => ({
	product: { id, categoryId, price },
	quantity,
});
const rule = (over: Partial<DiscountRule> = {}): DiscountRule => ({
	discountType: "percentage",
	value: 10,
	appliesTo: "components",
	productIds: [],
	categoryIds: [],
	subcategoryIds: [],
	...over,
});

describe("priceCart", () => {
	it("sin condiciones aplica a todo el carrito", () => {
		const result = priceCart(rule(), [line("a", "c1", 1000, 2), line("b", "c2", 500)], []);
		expect(result).toEqual({ subtotal: 2500, eligible: 2500 });
		expect(discountFor(rule(), result.eligible)).toBe(250);
	});

	it("con productos, categorías o sub-categorías solo cuenta lo que coincide", () => {
		const items = [line("a", "c1", 1000), line("b", "c2", 500), line("c", "sub1", 200)];
		expect(priceCart(rule({ productIds: ["a"] }), items, []).eligible).toBe(1000);
		expect(priceCart(rule({ categoryIds: ["c2"] }), items, []).eligible).toBe(500);
		expect(priceCart(rule({ subcategoryIds: ["sub1"] }), items, []).eligible).toBe(200);
		expect(priceCart(rule({ productIds: ["a"], subcategoryIds: ["sub1"] }), items, []).eligible).toBe(1200);
	});

	it("en un kit con appliesTo=components descuenta solo los componentes que coinciden", () => {
		const kit = { quantity: 2, components: [line("a", "c1", 1000, 1), line("b", "c2", 500, 2)] };
		const result = priceCart(rule({ productIds: ["a"], appliesTo: "components" }), [], [kit]);
		expect(result).toEqual({ subtotal: 4000, eligible: 2000 });
	});

	it("en un kit con appliesTo=kit descuenta el kit completo si un componente coincide", () => {
		const kit = { quantity: 2, components: [line("a", "c1", 1000, 1), line("b", "c2", 500, 2)] };
		expect(priceCart(rule({ productIds: ["a"], appliesTo: "kit" }), [], [kit])).toEqual({ subtotal: 4000, eligible: 4000 });
		expect(priceCart(rule({ productIds: ["zzz"], appliesTo: "kit" }), [], [kit]).eligible).toBe(0);
	});

	it("combina productos sueltos y kits", () => {
		const kit = { quantity: 1, components: [line("a", "c1", 1000)] };
		expect(priceCart(rule(), [line("b", "c2", 500)], [kit])).toEqual({ subtotal: 1500, eligible: 1500 });
	});
});

describe("discountFor", () => {
	it("el monto fijo nunca supera lo elegible y se redondea a 2 decimales", () => {
		expect(discountFor(rule({ discountType: "fixed", value: 5000 }), 2000)).toBe(2000);
		expect(discountFor(rule({ value: 33.333 }), 100)).toBe(33.33);
	});
});