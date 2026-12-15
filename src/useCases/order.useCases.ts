import { isValidObjectId, Types } from "mongoose";
import { ORDER_STATUS, Order, OrderItem } from "../models/order.model.js";
import { ADMIN_ROLES } from "../middleware/auth.middleware.js";
import { USER_ROLE, UserModel } from "../models/user.model.js";
import { orderServices } from "../services/order.service.js";
import { productServices } from "../services/product.service.js";

type ManualData = Partial<Pick<Order, "source" | "customer_name" | "history">>;

interface newOrderItem {
	product_id: string;
	quantity: number;
}

export const orderUseCases = {
		create: async (userId: string, requestedItems: newOrderItem[], extra: ManualData = {}) => {
		const items: OrderItem[] = [];
		let currency;

				// Repeated lines are added up so they can't get around the stock check.
		const quantities = new Map<string, number>();
		for (const { product_id, quantity } of requestedItems) {
			quantities.set(product_id, (quantities.get(product_id) ?? 0) + quantity);
		}

		for (const [product_id, quantity] of quantities) {
			const requestedItem = { product_id, quantity };
			const product = await productServices.findById(requestedItem.product_id);
			if (!product || !product.active) throw new Error("PRODUCT-NOT-AVAILABLE");
			if (requestedItem.quantity > product.stock) {
				throw new Error("INSUFFICIENT-STOCK");
			}
			if (currency && currency !== product.currency) {
				throw new Error("MIXED-CURRENCIES");
			}
			currency = product.currency;

			items.push({
				product_id: new Types.ObjectId(requestedItem.product_id),
				name: product.name,
				unit_price: product.price,
				quantity: requestedItem.quantity,
				subtotal: product.price * requestedItem.quantity,
			});
		}

		const total = items.reduce((sum, item) => sum + item.subtotal, 0);
		return await orderServices.create({
			user_id: new Types.ObjectId(userId),
			items,
			total,
			currency: currency!,
			status: ORDER_STATUS.PENDING,
						...extra,
		});
	},
		createManual: async (
		adminId: string,
		items: newOrderItem[],
		customer: { email?: string; name?: string },
	) => {
		let ownerId = adminId;
		if (customer.email) {
			const user = await UserModel.findOne({ email: customer.email.trim().toLowerCase() });
			if (!user) throw new Error("CUSTOMER-NOT-FOUND");
			ownerId = String(user._id);
		}
		return await orderUseCases.create(ownerId, items, {
			source: "MANUAL",
			customer_name: customer.name,
			history: [{ to: ORDER_STATUS.PENDING, by: new Types.ObjectId(adminId), at: new Date() }],
		});
	},
		updateStatus: async (id: string, status: ORDER_STATUS, adminId: string) => {
		if (!isValidObjectId(id)) throw new Error("ORDER-NOT-FOUND");
		const order = await orderServices.getById(id);
		if (!order) throw new Error("ORDER-NOT-FOUND");
		const allowed = {
			PENDING: ["PAID", "CANCELLED"],
			PAID: ["CANCELLED"],
			CANCELLED: [],
		}[order.status] as string[];
		if (!allowed.includes(status)) throw new Error("INVALID-TRANSITION");
		const updated = await orderServices.changeStatus(id, order.status, status, adminId);
		if (!updated) throw new Error("INVALID-TRANSITION");
		return updated;
	},
	listMine: async (userId: string) => {
		return await orderServices.listByUser(userId);
	},
	list: async () => {
		return await orderServices.list();
	},
	getById: async (id: string, userId: string, role: USER_ROLE) => {
		if (!isValidObjectId(id)) throw new Error("ORDER-NOT-FOUND");
		const order = await orderServices.getById(id);
		if (!order) throw new Error("ORDER-NOT-FOUND");

		const ownerId =
			typeof order.user_id === "object" && "_id" in order.user_id
				? String(order.user_id._id)
				: String(order.user_id);
		if (!ADMIN_ROLES.includes(role) && ownerId !== userId) {
			throw new Error("ORDER-FORBIDDEN");
		}
		return order;
	},
};
