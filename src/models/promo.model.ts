import { model, Schema } from "mongoose";

interface PromoType {
	name: string;
	value: number;
	active: boolean;
	uses: number | false;
	expiration: Date;
	createdAt: Date;
	updatedAt: Date;
}

const promoSchema = new Schema<PromoType>(
	{
		name: { type: String, required: true, unique: true },
		value: { type: Number, required: true , max: 100, min: 5},
		active: { type: Boolean, default: false },
		uses: {
			type: Schema.Types.Mixed,
			required: true,
			default: 1,
		},
		expiration: {
			type: Date,
			required: true,
			default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
		},
	},
	{ timestamps: true },
);

const PromoModel = model<PromoType>("Promo", promoSchema, "Promos");

export type { PromoType };
export { PromoModel };
