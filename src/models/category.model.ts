import { model, Schema } from "mongoose";

interface Category {
	name: string;
	description: string;
	isActive: boolean;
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
			required: true,
		},
		isActive: {
			type: Boolean,
			required: true,
		},
	},
	{ timestamps: true },
);

const CategoryModel = model<Category>("Category", categorySchema, "Categories");

export type { Category };
export { CategoryModel };
