import { HydratedDocument, QueryFilter, Types, UpdateQuery } from "mongoose";
import { Order, ORDER_STATUS, OrderModel, PAYMENT_STATUS } from "../models/order.model.js";

type NewOrder = Omit<Order, "cash_payment" | "payment_status" | "createdAt" | "updatedAt"> & {
	cash_payment?: boolean;
	payment_status?: PAYMENT_STATUS;
};

// Orders saved before 52 have no payment_status: they count as PENDING.
const paymentStatusFilter = (status: PAYMENT_STATUS) =>
	status === PAYMENT_STATUS.PENDING ? { $in: [PAYMENT_STATUS.PENDING, null] } : status;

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
	// PAID approves the payment and CANCELLED cancels it, in the same update.
	changeStatus: async (
		id: string,
		from: ORDER_STATUS,
		to: ORDER_STATUS,
		by: string,
		paymentFrom: PAYMENT_STATUS,
	) => {
		const at = new Date();
		const payment =
			to === ORDER_STATUS.PAID
				? PAYMENT_STATUS.APPROVED
				: to === ORDER_STATUS.CANCELLED
					? PAYMENT_STATUS.CANCELLED
					: undefined;
		const update: UpdateQuery<Order> = {
			status: to,
			$push: {
				history: { from, to, by, at },
				...(payment && { payment_history: { from: paymentFrom, to: payment, by, at } }),
			},
		};
		if (payment) update.payment_status = payment;
		return await OrderModel.findOneAndUpdate(
			{ _id: id, status: from, payment_status: paymentStatusFilter(paymentFrom) },
			update,
			{ new: true },
		);
	},
	// Same idea for the payment review: the previous payment status is part of
	// the filter, so approving or rejecting twice can only happen once.
	changePaymentStatus: async (
		id: string,
		from: PAYMENT_STATUS,
		to: PAYMENT_STATUS,
		by: string,
		reason?: string,
	) => {
		const at = new Date();
		const approved = to === PAYMENT_STATUS.APPROVED;
		const update: UpdateQuery<Order> = {
			payment_status: to,
			$push: {
				payment_history: { from, to, by, at, ...(reason && { reason }) },
				...(approved && { history: { from: ORDER_STATUS.PENDING, to: ORDER_STATUS.PAID, by, at } }),
			},
		};
		if (to === PAYMENT_STATUS.REJECTED) {
			update.payment_rejection_reason = reason;
		} else {
			update.$unset = { payment_rejection_reason: 1 };
		}
		if (approved) update.status = ORDER_STATUS.PAID;
		return await OrderModel.findOneAndUpdate(
			{ _id: new Types.ObjectId(id), status: ORDER_STATUS.PENDING, payment_status: paymentStatusFilter(from) },
			update,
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
