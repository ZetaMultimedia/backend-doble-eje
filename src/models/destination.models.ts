import { Schema, model, Document } from "mongoose";

// Interfaz para TypeScript
export interface IDeliveryLocation extends Document {
	user: Schema.Types.ObjectId;
	order?: Schema.Types.ObjectId;
	address?: string;
	postalCode?: string;
	city?: string;
	province?: string;
	availableForShipping: boolean;
	reference?: string;
	location: {
		type: string;
		coordinates: number[];
	};
	createdAt: Date;
	updatedAt: Date;
}

// Sub-esquema para reutilizar la estructura GeoJSON
const pointSchema = new Schema(
	{
		type: {
			type: String,
			enum: ["Point"],
			required: true,
			default: "Point",
		},
		coordinates: {
			type: [Number], // [longitud, latitud]
			required: true,
		},
	},
	{ _id: false },
);

const deliveryLocationSchema = new Schema<IDeliveryLocation>(
	{
		user: {
			type: Schema.Types.ObjectId,
			ref: "User",
			required: true,
			index: true,
		},
		order: {
			type: Schema.Types.ObjectId,
			ref: "Order",
			required: false,
			sparse: true,
			index: true,
		},
		address: {
			type: String,
			trim: true,
			maxlength: 500,
		},
		postalCode: { type: String, trim: true, maxlength: 20 },
		city: { type: String, trim: true, maxlength: 100 },
		province: { type: String, trim: true, maxlength: 100 },
		availableForShipping: { type: Boolean, default: true },
		reference: { type: String, trim: true, maxlength: 300 },
		location: {
			type: pointSchema,
			required: true,
		},
	},
	{ timestamps: true, collection: "Shipping" },
);

// Índice geoespacial para consultas futuras
deliveryLocationSchema.index({ location: "2dsphere" });

export const DeliveryLocationModel = model<IDeliveryLocation>(
	"DeliveryLocation",
	deliveryLocationSchema,
	"Shipping",
);
