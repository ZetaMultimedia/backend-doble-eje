import { QueryFilter } from "mongoose";
import { Cupon, CouponModel } from "../models/coupon.model.js";
import { OrderModel } from "../models/order.model.js";
import { paymentMethodExpression } from "../utils/payment.js";

type NewCoupon = Omit<
	Cupon,
	| "usedCount"
	| "createdAt"
	| "updatedAt"
	| "pendingDeletion"
	| "pendingDeletionRequestedAt"
	| "pendingDeletionRequestedBy"
	| "pendingDeletionReason"
>;

export const couponServices = {
	list: async (page: number, limit: number) => {
		const [items, total] = await Promise.all([
			CouponModel.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
			CouponModel.countDocuments(),
		]);
		return { items, total };
	},
	findById: async (id: string) => CouponModel.findById(id),
	findByCode: async (code: string) => CouponModel.findOne({ name: code.trim().toUpperCase() }),
	create: async (coupon: NewCoupon) => CouponModel.create(coupon),
	update: async (id: string, changes: Partial<NewCoupon>) =>
		CouponModel.findByIdAndUpdate(id, changes, { returnDocument: "after", runValidators: true }),
	delete: async (id: string) => CouponModel.findByIdAndDelete(id),
	countOrders: async (code: string) => OrderModel.countDocuments({ coupon: code }),
	markPendingDeletion: async (id: string, requestedBy: string, reason: string) =>
		CouponModel.findByIdAndUpdate(
			id,
			{
				active: false,
				pendingDeletion: true,
				pendingDeletionRequestedAt: new Date(),
				pendingDeletionRequestedBy: requestedBy,
				pendingDeletionReason: reason,
			},
			{ returnDocument: "after", runValidators: true },
		),
	// Suma un uso solo si todavía queda cupo: una única operación atómica,
	// así dos compras simultáneas no superan el límite de usos.
	redeem: async (code: string) => {
		const filter: QueryFilter<Cupon> = {
			name: code.trim().toUpperCase(),
			active: true,
			$or: [{ uses: false }, { $expr: { $lt: ["$usedCount", "$uses"] } }],
		};
		return CouponModel.findOneAndUpdate(filter, { $inc: { usedCount: 1 } }, { returnDocument: "after" });
	},
	// Devuelve un uso (pedido cancelado o que no se pudo crear). Nunca baja de 0.
	release: async (code: string) =>
		CouponModel.findOneAndUpdate(
			{ name: code.trim().toUpperCase(), usedCount: { $gt: 0 } },
			{ $inc: { usedCount: -1 } },
			{ returnDocument: "after" },
		),
	// Pedidos que usaron el cupón, agrupados por método de pago y estado.
	// Efectivo = CASH, transferencia directa = DIRECT_WIRE.
	ordersByPayment: async (code: string) =>
		OrderModel.aggregate<{ _id: { method: "CASH" | "DIRECT_WIRE"; status: string }; orders: number; revenue: number }>([
			{ $match: { coupon: code.trim().toUpperCase() } },
			{
				$group: {
					_id: { method: paymentMethodExpression, status: "$status" },
					orders: { $sum: 1 },
					revenue: { $sum: "$total" },
				},
			},
		]),
};
