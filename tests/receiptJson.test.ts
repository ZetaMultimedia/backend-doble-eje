import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { OrderModel } from "../src/models/order.model.js";

describe("order receipt JSON", () => {
	const order = new OrderModel({
		user_id: new Types.ObjectId(),
		items: [],
		total: 1,
		currency: "ARS",
		receipt: {
			url: "https://res.cloudinary.com/demo/image/authenticated/doble-eje/prod/payment-receipts/abc",
			public_id: "doble-eje/prod/payment-receipts/abc",
			mime_type: "image/png",
			size: 10,
			uploaded_by: new Types.ObjectId(),
		},
	});

	it("shows the protected route instead of the storage URL and hides the public_id", () => {
		const json = JSON.parse(JSON.stringify(order));
		expect(json.receipt).toEqual({
			url: `/api/orders/${order._id}/receipt`,
			mime_type: "image/png",
			size: 10,
			uploaded_at: expect.any(String),
		});
		expect(JSON.stringify(json)).not.toMatch(/cloudinary|public_id|doble-eje/);
	});

	it("keeps the storage data on the document for the backend", () => {
		expect(order.receipt?.public_id).toBe("doble-eje/prod/payment-receipts/abc");
		expect(order.toObject().receipt?.url).toContain("cloudinary");
	});

	it("leaves orders without a receipt alone", () => {
		const plain = new OrderModel({ user_id: new Types.ObjectId(), items: [], total: 1, currency: "ARS" });
		expect(JSON.parse(JSON.stringify(plain))).not.toHaveProperty("receipt");
	});
});