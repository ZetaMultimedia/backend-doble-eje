import { model, Schema } from "mongoose";

enum USER_ROLE {
	MASTER_ADMIN = "MASTER_ADMIN",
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
	{ timestamps: true },
);

const UserModel = model<User>("User", userSchema, "Users");
export type { User };
export { USER_ROLE, UserModel };
