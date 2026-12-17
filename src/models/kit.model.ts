import { model, Schema, Types } from "mongoose";

interface KitCompatibilityCombination {
	subcategoryIds: Types.ObjectId[];
	quantity?: number;
}

interface KitCompatibilityRule {
	requiredSubcategoryIds?: Types.ObjectId[];
	allowedSubcategoryIds?: Types.ObjectId[];
	combinations?: KitCompatibilityCombination[];
}

interface Kit {
	name: string;
	active: boolean;
	compatibility: KitCompatibilityRule;
	components?: { product_id: Types.ObjectId; quantity: number }[];
	createdAt: Date;
	updatedAt: Date;
}

const kitCompatibilitySchema = new Schema<KitCompatibilityRule>(
	{
		requiredSubcategoryIds: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
		allowedSubcategoryIds: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
		combinations: {
			type: [
				new Schema<KitCompatibilityCombination>(
					{
						subcategoryIds: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
						quantity: { type: Number, default: 1, min: 1 },
					},
					{ _id: false },
				),
			],
			default: [],
		},
	},
	{ _id: false },
);

const KitSchema = new Schema<Kit>(
	{
		name: { type: String, required: true, trim: true, maxlength: 120 },
		active: { type: Boolean, required: true, default: true },
		compatibility: { type: kitCompatibilitySchema, required: true, default: () => ({}) },
		components: {
			type: [
				new Schema(
					{
						product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
						quantity: { type: Number, required: true, min: 1 },
					},
					{ _id: false },
				),
			],
			default: undefined,
		},
	},
	{ timestamps: true },
);

const KitModel = model<Kit>("Kit", KitSchema, "Kits");

export type { Kit, KitCompatibilityRule, KitCompatibilityCombination };
export { KitModel };
