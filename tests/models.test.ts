import { describe, expect, it } from "vitest";
import { CouponModel } from "../src/models/coupon.model.js";
import { OrderModel } from "../src/models/order.model.js";
import { PromoModel } from "../src/models/promo.model.js";

const thirtyDays = 30 * 24 * 60 * 60 * 1000;

describe("model defaults", () => {
	it("defaults coupons to one use and an expiration 30 days from creation", () => {
		const before = Date.now();
		const coupon = new CouponModel({ name: "test-coupon", value: 10 });
		const after = Date.now();

		expect(coupon.uses).toBe(1);
		expect(coupon.expiration.getTime()).toBeGreaterThanOrEqual(before + thirtyDays);
		expect(coupon.expiration.getTime()).toBeLessThanOrEqual(after + thirtyDays);
	});

	it("defaults promos to one use and an expiration 30 days from creation", () => {
		const before = Date.now();
		const promo = new PromoModel({ name: "test-promo", value: 10 });
		const after = Date.now();

		expect(promo.uses).toBe(1);
		expect(promo.expiration.getTime()).toBeGreaterThanOrEqual(before + thirtyDays);
		expect(promo.expiration.getTime()).toBeLessThanOrEqual(after + thirtyDays);
	});

	it("allows unlimited uses for coupons and promos when uses is false", async () => {
		const coupon = new CouponModel({
			name: "unlimited-coupon",
			value: 10,
			uses: false,
		});
		const promo = new PromoModel({
			name: "unlimited-promo",
			value: 10,
			uses: false,
		});

		await coupon.validate();
		await promo.validate();
		expect(coupon.uses).toBe(false);
		expect(promo.uses).toBe(false);
	});

	it("defaults orders to a pending cash payment", () => {
		const order = new OrderModel();

		expect(order.payment_method).toBe("CASH");
		expect(order.payment_status).toBe("PENDING");
	});
});
