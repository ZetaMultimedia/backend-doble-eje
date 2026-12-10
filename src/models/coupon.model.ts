import { model, Schema } from "mongoose";

interface Cupon {
	name: string;
	description?: string;
	value: number;
	uses: number | false;
	expiration: Date;
	active: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const cuponSchema = new Schema<Cupon>(
	{
		name: { type: String, required: true, unique: true },
		description: { type: String, required: false },
		value: { type: Number, required: true, max: 100, min: 5 },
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
	},
	{ timestamps: true },
);

const CouponModel = model<Cupon>("Coupon", cuponSchema, "Coupons");

export type { Cupon };
export { CouponModel };
