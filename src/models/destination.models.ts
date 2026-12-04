import { Schema, model, Document } from "mongoose";

// Interfaz para TypeScript
export interface IDeliveryLocation extends Document {
	user: Schema.Types.ObjectId;
	order: Schema.Types.ObjectId;
	address?: string;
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
			required: true,
			unique: true, // Asumiendo que un pedido tiene una única ubicación de entrega
			index: true,
		},
		address: {
			type: String,
			trim: true,
		},
		location: {
			type: pointSchema,
			required: true,
		},
	},
	{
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
		collection: "Shipping", // Nombre explícito de la colección en Mongo
	},
);

// Índice geoespacial para consultas futuras
deliveryLocationSchema.index({ location: "2dsphere" });

export const DeliveryLocationModel = model<IDeliveryLocation>(
	"DeliveryLocation",
	deliveryLocationSchema,
	"Shipping",
);
