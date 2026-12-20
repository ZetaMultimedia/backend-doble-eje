import { model, Schema, Types } from "mongoose";
import { CURRENCY } from "./product.model.js";

enum ORDER_STATUS {
	PENDING = "PENDING",
	PAID = "PAID",
	PREPARING = "PREPARING",
	SCHEDULED = "SCHEDULED",
	IN_DISTRIBUTION = "IN_DISTRIBUTION",
	DELIVERED = "DELIVERED",
	CANCELLED = "CANCELLED",
}

// 52 - endpoint/payment: cash first, or a direct transfer.
enum PAYMENT_METHOD {
	CASH = "CASH",
	DIRECT_WIRE = "DIRECT_WIRE",
}

// Separate from the order status. APPROVED goes with order status PAID and
// CANCELLED with a cancelled order; the rest only exist while it's PENDING.
enum PAYMENT_STATUS {
	PENDING = "PENDING",
	RECEIPT_SENT = "RECEIPT_SENT",
	IN_REVIEW = "IN_REVIEW",
	APPROVED = "APPROVED",
	REJECTED = "REJECTED",
	CANCELLED = "CANCELLED",
}

interface OrderItem {
	product_id: Types.ObjectId;
	name: string;
	unit_price: number;
	price?: number;
	quantity: number;
	subtotal: number;
	promo?: string;
	category_id?: Types.ObjectId;
	category_name?: string;
	subcategory_id?: Types.ObjectId;
	subcategory_name?: string;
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

interface PaymentEvent {
	from?: PAYMENT_STATUS;
	to: PAYMENT_STATUS;
	by: Types.ObjectId;
	at: Date;
	reason?: string;
}

// Filled in by the receipt upload (53 - endpoint/payment-receipts).
interface PaymentReceipt {
	url: string;
	public_id: string;
	mime_type: string;
	size: number;
	uploaded_at: Date;
	uploaded_by: Types.ObjectId;
}

interface Order {
	user_id: Types.ObjectId;
	items: OrderItem[];
	delivery_address?: string;
	delivery_zone_id?: Types.ObjectId;
	delivery_zone_name?: string;
	scheduled_delivery_date?: Date;
	scheduled_delivery_day?: number;
	// Before the coupon discount. Older orders don't have it (total = subtotal).
	subtotal?: number;
	discount?: number;
	total: number;
	currency: CURRENCY;
	coupon?: string;
	status: ORDER_STATUS;
	payment_method: PAYMENT_METHOD;
	payment_status: PAYMENT_STATUS;
	payment_rejection_reason?: string;
	payment_history?: PaymentEvent[];
	receipt?: PaymentReceipt;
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
		price: { type: Number, required: false, min: 0 },
		quantity: { type: Number, required: true, min: 1 },
		subtotal: { type: Number, required: true },
		promo: { type: String, required: false, ref: "Promo", trim: true },
		category_id: { type: Schema.Types.ObjectId, ref: "Category", required: false },
		category_name: { type: String, required: false, trim: true },
		subcategory_id: { type: Schema.Types.ObjectId, ref: "Category", required: false },
		subcategory_name: { type: String, required: false, trim: true },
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
	delivery_address: { type: String, trim: true, maxlength: 500 },
	delivery_zone_id: { type: Schema.Types.ObjectId, ref: "Zone" },
	delivery_zone_name: { type: String, trim: true, maxlength: 60 },
	scheduled_delivery_date: { type: Date },
	scheduled_delivery_day: { type: Number, min: 0, max: 6 },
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
		payment_method: {
			type: String,
			enum: Object.values(PAYMENT_METHOD),
			default: PAYMENT_METHOD.CASH,
			required: true,
		},
		payment_status: {
			type: String,
			enum: Object.values(PAYMENT_STATUS),
			default: PAYMENT_STATUS.PENDING,
			required: true,
		},
		payment_rejection_reason: { type: String, trim: true, maxlength: 300 },
		payment_history: {
			type: [
				{
					_id: false,
					from: { type: String, enum: Object.values(PAYMENT_STATUS) },
					to: { type: String, enum: Object.values(PAYMENT_STATUS), required: true },
					by: { type: Schema.Types.ObjectId, ref: "User", required: true },
					at: { type: Date, default: Date.now },
					reason: { type: String, trim: true, maxlength: 300 },
				},
			],
			default: [],
		},
		receipt: {
			type: new Schema<PaymentReceipt>(
				{
					url: { type: String, required: true },
					public_id: { type: String, required: true },
					mime_type: { type: String, required: true },
					size: { type: Number, required: true, min: 0 },
					uploaded_at: { type: Date, default: Date.now },
					uploaded_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
				},
				{_id: false,
					// El JSON del pedido nunca incluye la URL de Cloudinary ni el public_id. `url` es la
					// ruta protegida que sirve el archivo (53 - endpoint/payment-receipts), así que
					// GET /api/orders, /me y /:id no pueden filtrarlo.
					toJSON: {
						transform: (doc, ret) => {
							const owner = (doc as { ownerDocument?: () => { _id: unknown } }).ownerDocument?.();
							return {
								url: `/api/orders/${String(owner?._id)}/receipt`,
								mime_type: ret.mime_type,
								size: ret.size,
								uploaded_at: ret.uploaded_at,
							};
						},
					},
				},
 			),
			required: false,
		},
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
orderSchema.index({ payment_status: 1, createdAt: -1 });

const OrderModel = model<Order>("Order", orderSchema, "Orders");

export type { KitOrderSnapshot, Order, OrderItem, PaymentEvent, PaymentReceipt };
export { ORDER_STATUS, OrderModel, PAYMENT_METHOD, PAYMENT_STATUS };
