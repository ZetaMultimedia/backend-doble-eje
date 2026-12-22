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
	featured: boolean;
	hidden: boolean;
	category_id: Types.ObjectId;
	subcategory_id?: Types.ObjectId | null;
	createdBy_id: Types.ObjectId;
	images: ProductImage[];
	createdAt: Date;
	updatedAt: Date;
	pendingDeletion: boolean;
	pendingDeletionRequestedAt?: Date | null;
	pendingDeletionRequestedBy?: Types.ObjectId | null;
	pendingDeletionReason?: string;
}

// url + public_id: the public_id is needed to delete the image from Cloudinary.
const productImageSchema = new Schema<ProductImage>(
	{
		url: { type: String, required: true, trim: true },
		public_id: { type: String, required: true, trim: true },
	},
	{ _id: false },
);

const productSchema = new Schema<Product>(
	{
		name: { type: String, required: true, trim: true, maxlength: 120 },
		description: {
			type: String,
			required: true,
			trim: true,
			minlength: 5,
			maxlength: 255,
		},
		price: {
			type: Number,
			required: true,
			min: 0,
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
			min: 0,
			validate: {
				validator: Number.isInteger,
				message: "El stock debe ser un número entero",
			},
		},
		active: {
			type: Boolean,
			required: true,
			default: false,
		},
		featured: { type: Boolean, required: true, default: false },
		hidden: { type: Boolean, required: true, default: false },
		category_id: {
			type: Schema.Types.ObjectId,
			required: true,
			ref: "Category",
		},
		subcategory_id: {
			type: Schema.Types.ObjectId,
			required: false,
			default: null,
			ref: "Category",
		},
		createdBy_id: {
			type: Schema.Types.ObjectId,
			required: true,
			ref: "User",
		},
		images: {
			type: [productImageSchema],
			default: [],
		},
		pendingDeletion: { type: Boolean, default: false },
		pendingDeletionRequestedAt: { type: Date, default: null },
		pendingDeletionRequestedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
		pendingDeletionReason: { type: String, default: "" },
	},
	{ timestamps: true },
);

// Catalog listing: active products, optionally by category, newest first.
productSchema.index({ active: 1, category_id: 1, createdAt: -1 });
productSchema.index({ name: 1 });

const ProductModel = model<Product>("Product", productSchema, "Catalog");

export type { Product, ProductImage };
export { CURRENCY, ProductModel };
