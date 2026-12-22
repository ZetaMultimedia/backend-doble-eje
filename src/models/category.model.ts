import { model, Schema, Types } from "mongoose";

interface Category {
	name: string;
	description: string;
	isActive: boolean;
	pendingDeletion: boolean;
	pendingDeletionRequestedAt?: Date | null;
	pendingDeletionRequestedBy?: Types.ObjectId | null;
	pendingDeletionReason?: string;
	parent_id?: Types.ObjectId | null;
	subcategories: Types.ObjectId[];
	createdAt: Date;
	updatedAt: Date;
}

const categorySchema = new Schema<Category>(
	{
		name: {
			type: String,
			required: true,
			unique: true,
		},
		description: {
			type: String,
			required: false,
			default: "",
		},
			parent_id: { type: Schema.Types.ObjectId, ref: "Category", default: null },
			subcategories: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
		isActive: {
			type: Boolean,
			required: true,
			default: true,
		},
		pendingDeletion: { type: Boolean, required: true, default: false },
		pendingDeletionRequestedAt: { type: Date, default: null },
		pendingDeletionRequestedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
		pendingDeletionReason: { type: String, default: "" },
	},
	{ timestamps: true },
);
categorySchema.index(
{ name: 1 },
{
    unique: true,
    name: "category_name_unique_ci",
    collation: { locale: "es", strength: 1 },
},
);

const CategoryModel = model<Category>("Category", categorySchema, "Categories");

export type { Category };
export { CategoryModel };
