import { QueryFilter } from "mongoose";
import { Cupon, CouponModel } from "../models/coupon.model.js";
import { OrderModel } from "../models/order.model.js";

type NewCoupon = Omit<Cupon, "usedCount" | "createdAt" | "updatedAt">;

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
		CouponModel.findByIdAndUpdate(id, changes, { new: true, runValidators: true }),
	delete: async (id: string) => CouponModel.findByIdAndDelete(id),
	// Suma un uso solo si todavía queda cupo: una única operación atómica,
	// así dos compras simultáneas no superan el límite de usos.
	redeem: async (code: string) => {
		const filter: QueryFilter<Cupon> = {
			name: code.trim().toUpperCase(),
			active: true,
			$or: [{ uses: false }, { $expr: { $lt: ["$usedCount", "$uses"] } }],
		};
		return CouponModel.findOneAndUpdate(filter, { $inc: { usedCount: 1 } }, { new: true });
	},
	// Devuelve un uso (pedido cancelado o que no se pudo crear). Nunca baja de 0.
	release: async (code: string) =>
		CouponModel.findOneAndUpdate(
			{ name: code.trim().toUpperCase(), usedCount: { $gt: 0 } },
			{ $inc: { usedCount: -1 } },
			{ new: true },
		),
	// Pedidos que usaron el cupón, agrupados por método de pago y estado.
	// Hoy el pedido solo guarda cash_payment: efectivo = CASH, el resto = transferencia
	// directa (DIRECT_WIRE), porque el flujo ya no depende de MercadoPago.
	ordersByPayment: async (code: string) =>
		OrderModel.aggregate<{ _id: { method: "CASH" | "DIRECT_WIRE"; status: string }; orders: number; revenue: number }>([
			{ $match: { coupon: code.trim().toUpperCase() } },
			{
				$group: {
					_id: { method: { $cond: ["$cash_payment", "CASH", "DIRECT_WIRE"] }, status: "$status" },
					orders: { $sum: 1 },
					revenue: { $sum: "$total" },
				},
			},
		]),
};