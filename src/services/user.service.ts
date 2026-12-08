import { UserModel } from "../models/user.model.js";

const SAFE_USER_SELECT = "-passwordHash";

export const userServices = {
	list: async (page: number, limit: number) => {
		const skip = (page - 1) * limit;
		const [users, total] = await Promise.all([
			UserModel.find().select(SAFE_USER_SELECT).sort({ createdAt: -1 }).skip(skip).limit(limit),
			UserModel.countDocuments(),
		]);
		return { users, total };
	},
};
