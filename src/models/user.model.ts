import { model, Schema } from "mongoose";

enum USER_ROLE {
	ADMIN = "ADMIN",
	CLIENT = "CLIENT",
}

interface User {
	name: string;
	lastname: string;
	email: string;
	passwordHash: string;
	active: boolean;
	role: USER_ROLE;
	createdAt: Date;
	updatedAt: Date;
}
const userSchema = new Schema<User>(
	{
		name: {
			type: String,
			required: true,
		},
		lastname: {
			type: String,
			required: true,
		},
		active: {
			type: Boolean,
			required: true,
			default: false,
		},
		email: {
			type: String,
			required: true,
			unique: true,
		},
		passwordHash: {
			type: String,
			required: true,
		},
		role: {
			type: String,
			enum: Object.values(USER_ROLE),
			required: true,
			default: USER_ROLE.CLIENT,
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

const UserModel = model<User>("User", userSchema);
export type { User };
export { USER_ROLE, UserModel };
