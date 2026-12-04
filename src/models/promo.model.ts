import { model, Schema, Types } from "mongoose";

interface PromoType {
	name: String;
	value: number;
	active: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const promoSchema = new Schema<PromoType>(
	{
		name: { type: String, required: true, unique: true },
		value: { type: Number, required: true },
		active: { type: Boolean, default: false },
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

const CouponModel = model<PromoType>("Promo", promoSchema, "Promos");
