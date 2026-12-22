import { model, Schema, Types } from "mongoose";

type DiscountType = "percentage" | "fixed";
// En un kit: el descuento alcanza solo a los componentes que cumplen las
// condiciones ("components") o a todo el kit si alguno las cumple ("kit").
type AppliesTo = "components" | "kit";

interface Cupon {
	// Código que escribe el cliente (se guarda en mayúsculas).
	name: string;
	description?: string;
	discountType: DiscountType;
	// Porcentaje (0-100) o monto fijo, según discountType.
	value: number;
	startsAt?: Date | null;
	expiration: Date;
	active: boolean;
	// Límite de usos; false = ilimitado.
	uses: number | false;
	usedCount: number;
	minAmount?: number | null;
	// Vacío = aplica a todos los productos / categorías.
	productIds: Types.ObjectId[];
	categoryIds: Types.ObjectId[];
	subcategoryIds: Types.ObjectId[];
	appliesTo: AppliesTo;
	// Si está definido, solo ese cliente puede usarlo.
	userId?: Types.ObjectId | null;
	pendingDeletion: boolean;
	pendingDeletionRequestedAt?: Date | null;
	pendingDeletionRequestedBy?: Types.ObjectId | null;
	pendingDeletionReason?: string;
	createdAt: Date;
	updatedAt: Date;
}

const cuponSchema = new Schema<Cupon>(
	{
		name: { type: String, required: true, unique: true, trim: true, uppercase: true },
		description: { type: String, required: false },
		discountType: { type: String, enum: ["percentage", "fixed"], default: "percentage" },
		// El rango según el tipo (porcentaje <= 100) se valida en los casos de uso.
		value: { type: Number, required: true, min: 0 },
		startsAt: { type: Date, default: null },
		uses: {
			type: Schema.Types.Mixed,
			required: false,
			default: 1,
		},
		expiration: {
			type: Date,
			required: true,
			default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
		},
		active: { type: Boolean, default: false },
		usedCount: { type: Number, default: 0, min: 0 },
		minAmount: { type: Number, default: null, min: 0 },
		productIds: { type: [{ type: Schema.Types.ObjectId, ref: "Product" }], default: [] },
		categoryIds: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
		subcategoryIds: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
		appliesTo: { type: String, enum: ["components", "kit"], default: "components" },
		userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
		pendingDeletion: { type: Boolean, default: false },
		pendingDeletionRequestedAt: { type: Date, default: null },
		pendingDeletionRequestedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
		pendingDeletionReason: { type: String, default: "" },
	},
	{ timestamps: true },
);

const CouponModel = model<Cupon>("Coupon", cuponSchema, "Coupons");

export type { AppliesTo, Cupon, DiscountType };
export { CouponModel };
