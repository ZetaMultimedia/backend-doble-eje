import { HydratedDocument, Query, QueryFilter, Types } from "mongoose";
import { Order, ORDER_STATUS, OrderModel } from "../models/order.model.js";

type NewOrder = Omit<Order, "cash_payment" | "createdAt" | "updatedAt"> & {
	cash_payment?: boolean;
};

export const orderServices = {
	create: async (order: NewOrder) => {
		return await OrderModel.create(order);
	},
	listByUser: async (userId: string) => {
		return await OrderModel.find({ user_id: userId }).sort({ createdAt: -1 });
	},
	list: async () => {
		return await OrderModel.find()
			.populate("user_id", "firstName lastName email")
			.sort({ createdAt: -1 });
	},
	getById: async (id: string) => {
		return await OrderModel.findById(id).populate(
			"user_id",
			"name lastname email",
		);
	},
		// Filtering by the previous status avoids overwriting a concurrent change.
	changeStatus: async (id: string, from: ORDER_STATUS, to: ORDER_STATUS, by: string) => {
		return await OrderModel.findOneAndUpdate(
			{ _id: id, status: from },
			{ status: to, $push: { history: { from, to, by, at: new Date() } } },
			{ new: true },
		);
	},
	savePreference: async (id: string, preferenceId: string) => {
		return await OrderModel.findByIdAndUpdate(
			id,
			{ mercadopago_preference_id: preferenceId },
			{ new: true },
		);
	},
	markAsPaid: async (
		id: string,
		paymentId: string,
	): Promise<HydratedDocument<Order> | null> => {
		const filter: QueryFilter<Order> = {
			_id: new Types.ObjectId(id),
			status: ORDER_STATUS.PENDING,
		};
		return await OrderModel.findOneAndUpdate(
			filter,
			{ status: ORDER_STATUS.PAID, mercadopago_payment_id: paymentId },
			{ new: true },
		);
	},
};
