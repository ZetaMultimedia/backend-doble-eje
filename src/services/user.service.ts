import { User, UserModel } from "../models/user.model.js";

type NewUser = Pick<
	User,
	"name" | "lastname" | "email" | "passwordHash" | "active" | "role"
>;

export const userServices = {
	findByEmail: async (email: string) => {
		return await UserModel.findOne({ email });
	},
	findById: async (id: string) => {
		return await UserModel.findById(id).select("-passwordHash");
	},
	create: async (user: NewUser) => {
		return await UserModel.create(user);
	},
};
