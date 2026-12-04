import { model, Schema } from "mongoose";

interface Category {
	name: string;
	description: string;
	active: boolean;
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
		active: {
			type: Boolean,
			required: true,
		},
	},
	{
		// 2. Configuración de timestamps con hora de Argentina
		// en front formatear usando:
		// new Date(product.createdAt).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })
		timestamps: {
			createdAt: "createdAt",
			updatedAt: "updatedAt",
			currentTime: () => {
				// Opción A: Forzar la hora de Argentina usando Intl
				const now = new Date();
				const argentinaTime = new Date(
					now.toLocaleString("en-US", {
						timeZone: "America/Argentina/Buenos_Aires",
					}),
				);
				return argentinaTime;
			},
		},
	},
);

const CategoryModel = model<Category>("Category", categorySchema, "Categories");

export type { Category };
export { CategoryModel };
