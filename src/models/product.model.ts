import { model, Schema, Types } from "mongoose";

interface ProductImage {
	url: string;
	public_id: string;
}

enum CURRENCY {
	ARS = "ARS",
	USD = "USD",
}

interface Product {
	name: string;
    description: string;
	price: number;
	currency: CURRENCY;
	stock: number;
	active: boolean;
	category_id: Types.ObjectId;
	createdBy_id: Types.ObjectId;
	image?: ProductImage;
	createdAt: Date;
	updatedAt: Date;
}

const productSchema = new Schema<Product>(
	{
		name: { type: String, required: true, trim: true },
        description: { type: String, required: true, min: 5, max: 255},
		price: {
			type: Number,
			required: true, min: 0
		},
		currency: {
			type: String,
			enum: Object.values(CURRENCY),
			required: true,
			default: CURRENCY.ARS,
		},
		stock: {
			type: Number,
			required: true,
            min: 0
		},
		active: {
			type: Boolean,
			required: true,
			default: false,
		},
		category_id: {
			type: Schema.Types.ObjectId,
			required: true,
			ref: "Category",
		},
		createdBy_id: {
			type: Schema.Types.ObjectId,
			required: true,
			ref: "User",
		},
		image: {
			type: {
				url: { type: String, required: true },
			},
			public_id: {
				type: String,
				required: true,
			},
			required: false,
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

const ProductModel = model<Product>("Product", productSchema, "Catalog");

export type { Product, ProductImage };
export { CURRENCY, ProductModel };
