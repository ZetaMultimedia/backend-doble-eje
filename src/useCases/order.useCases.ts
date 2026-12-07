import { isValidObjectId } from "mongoose";
import { OrderItem } from "../models/order.model.js";
import { USER_ROLE } from "../models/user.model.js";
import { orderServices } from "../services/order.service.js";

interface newOrderItem {
	product_id: string;
	quantity: number;
}

export const orderUseCases = {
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
		if (role !== USER_ROLE.ADMIN && ownerId !== userId) {
			throw new Error("ORDER-FORBIDDEN");
		}
		return order;
	},
};
