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
			required: false,
			default: "",
		},
		isActive: {
			type: Boolean,
			required: true,
			default: true,
		},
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
