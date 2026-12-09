import { model, Schema } from "mongoose";

enum USER_ROLE {
	MASTER_ADMIN = "MASTER_ADMIN",
	ADMIN = "ADMIN",
	CLIENT = "CLIENT",
}

interface User {
	firstName: string;
	lastName: string;
	email: string;
	passwordHash: string;
	role: USER_ROLE;
	isActive: boolean;
	createdAt: Date;
	updatedAt: Date;
}
const userSchema = new Schema<User>(
	{
		firstName: {
			type: String,
			required: true,
			trim: true,
		},
		lastName: {
			type: String,
			required: true,
			trim: true,
		},
		email: {
			type: String,
			required: true,
			unique: true,
			trim: true,
			lowercase: true,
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
		isActive: {
			type: Boolean,
			required: true,
			default: true,
		},
	},
	{ timestamps: true },
);

const UserModel = model<User>("User", userSchema, "Users");
export type { User };
export { USER_ROLE, UserModel };
