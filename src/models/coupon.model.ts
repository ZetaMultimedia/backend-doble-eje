import { model, Schema, Types } from "mongoose";

interface Cupon {
	name: String;
	description: String;
	value: number;
	uses: number | boolean;
	expiration: Date | boolean;
	active: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const cuponSchema = new Schema<Cupon>(
	{
		name: { type: String, required: true, unique: true },
		description: { type: String, required: false},
		value: { type: Number, required: true },
		uses: { type: Number, required: false, default: 1},
		expiration: { type: Date, required: false, default: false},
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

const CouponModel = model<Cupon>("Coupon", cuponSchema, "Coupons");
