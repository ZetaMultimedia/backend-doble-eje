import { model, Schema, Types } from "mongoose";
import { CURRENCY } from "./product.model.js";

enum ORDER_STATUS {
	PENDING = "PENDING",
	PAID = "PAID",
	CANCELLED = "CANCELLED",
}

interface OrderItem {
	product_id: Types.ObjectId;
	name: string;
	unit_price: number;
	quantity: number;
	subtotal: number;
	promo?: string;
}

interface KitOrderSnapshot {
	kit_id?: Types.ObjectId;
	name?: string;
	quantity: number;
	currency: CURRENCY;
	total: number;
	components: OrderItem[];
}

interface OrderEvent {
	from?: ORDER_STATUS;
	to: ORDER_STATUS;
	by: Types.ObjectId;
	at: Date;
}

interface Order {
	user_id: Types.ObjectId;
	items: OrderItem[];
	// Before the coupon discount. Older orders don't have it (total = subtotal).
	subtotal?: number;
	discount?: number;
	total: number;
	currency: CURRENCY;
	coupon?: string;
	status: ORDER_STATUS;
	cash_payment: boolean;
	mercadopago_preference_id?: string;
	mercadopago_payment_id?: string;
	createdAt: Date;
	updatedAt: Date;
	source?: "ONLINE" | "MANUAL";
	customer_name?: string;
	history?: OrderEvent[];
	kits?: KitOrderSnapshot[];
}

const orderItemSchema = new Schema<OrderItem>(
	{
		product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
		name: { type: String, required: true },
		unit_price: { type: Number, required: true },
		quantity: { type: Number, required: true, min: 1 },
		subtotal: { type: Number, required: true },
		promo: { type: String, required: false, ref: "Promo", trim: true },
	},
	{ _id: false },
);

const kitOrderSnapshotSchema = new Schema<KitOrderSnapshot>(
	{
		kit_id: { type: Schema.Types.ObjectId, ref: "Kit", required: false },
		name: { type: String, trim: true, maxlength: 120 },
		quantity: { type: Number, required: true, min: 1 },
		currency: { type: String, enum: Object.values(CURRENCY), required: true },
		total: { type: Number, required: true, min: 0 },
		components: { type: [orderItemSchema], required: true },
	},
	{ _id: false },
);

const orderSchema = new Schema<Order>(
	{
		user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
		items: { type: [orderItemSchema], required: true },
		subtotal: { type: Number, min: 0 },
		discount: { type: Number, min: 0, default: 0 },
		total: { type: Number, required: true },
		currency: {
			type: String,
			enum: Object.values(CURRENCY),
			required: true,
		},
		coupon: { type: String, required: false, ref: "Coupon", trim: true },
		status: {
			type: String,
			enum: Object.values(ORDER_STATUS),
			default: ORDER_STATUS.PENDING,
			required: true,
		},
		cash_payment: { type: Boolean, default: false, required: true },
		mercadopago_preference_id: { type: String },
		mercadopago_payment_id: { type: String },
		source: { type: String, enum: ["ONLINE", "MANUAL"], default: "ONLINE" },
		customer_name: { type: String, trim: true, maxlength: 120 },
		kits: { type: [kitOrderSnapshotSchema], default: [] },
		history: [
			{
				_id: false,
				from: String,
				to: { type: String, required: true },
				by: { type: Schema.Types.ObjectId, ref: "User", required: true },
				at: { type: Date, default: Date.now },
			},
		],
	},
	{ timestamps: true },
);

// Índices para las métricas (/api/metrics).
orderSchema.index({ createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ user_id: 1, createdAt: -1 });
orderSchema.index({ "items.product_id": 1 });
orderSchema.index({ coupon: 1 });

const OrderModel = model<Order>("Order", orderSchema, "Orders");

export type { KitOrderSnapshot, Order, OrderItem };
export { ORDER_STATUS, OrderModel };
