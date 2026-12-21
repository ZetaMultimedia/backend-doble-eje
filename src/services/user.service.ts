import { UserModel } from "../models/user.model.js";
import { USER_ROLE, type NotificationPreferences } from "../models/user.model.js";

const SAFE_USER_SELECT = "-passwordHash";

export interface CreateUserData {
	firstName: string;
	lastName: string;
	email: string;
	passwordHash: string;
	role: USER_ROLE;
	isActive: boolean;
}

export interface UpdateUserData {
	firstName?: string;
	lastName?: string;
	email?: string;
	passwordHash?: string;
	role?: USER_ROLE;
	isActive?: boolean;
	notificationPreferences?: NotificationPreferences;
}

type LegacyCreateUserData = {
	name: string;
	lastname: string;
	email: string;
	passwordHash: string;
	role: USER_ROLE;
	active: boolean;
};

function normalizeCreateData(
	data: CreateUserData | LegacyCreateUserData,
): CreateUserData {
	if ("firstName" in data) return data;
	return {
		firstName: data.name,
		lastName: data.lastname,
		email: data.email,
		passwordHash: data.passwordHash,
		role: data.role,
		isActive: data.active,
	};
}

export const userServices = {
	list: async (page: number, limit: number) => {
		const skip = (page - 1) * limit;
		const [users, total] = await Promise.all([
			UserModel.find().select(SAFE_USER_SELECT).sort({ createdAt: -1 }).skip(skip).limit(limit),
			UserModel.countDocuments(),
		]);
		return { users, total };
	},

	findById: async (id: string) => {
		return await UserModel.findById(id).select(SAFE_USER_SELECT);
	},

	findByEmail: async (email: string) => {
		return await UserModel.findOne({ email });
	},

	create: async (data: CreateUserData | LegacyCreateUserData) => {
		const user = await UserModel.create(normalizeCreateData(data));
		return await UserModel.findById(user._id).select(SAFE_USER_SELECT);
	},

	updateById: async (id: string, data: UpdateUserData) => {
		return await UserModel.findByIdAndUpdate(id, data, {
			new: true,
			runValidators: true,
		}).select(SAFE_USER_SELECT);
	},

	deleteById: async (id: string) => {
		return await UserModel.findByIdAndUpdate(
			id,
			{ isActive: false },
			{ new: true, runValidators: true },
		).select(SAFE_USER_SELECT);
	},
};
