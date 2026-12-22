import { UserModel } from "../models/user.model.js";
import { USER_ROLE, type NotificationPreferences } from "../models/user.model.js";

const SAFE_USER_SELECT = "-passwordHash";

function assertFutureExpiry(expiresAt: Date) {
	if (!(expiresAt instanceof Date) || Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
		throw new Error("EMAIL-TOKEN-EXPIRY-INVALID");
	}
}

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
	emailVerified?: boolean;
	emailVerificationTokenHash?: string;
	emailVerificationExpiresAt?: Date;
	passwordResetTokenHash?: string;
	passwordResetExpiresAt?: Date;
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

	findByIdWithPasswordHash: async (id: string) => {
		return await UserModel.findById(id).select("+passwordHash");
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

	setEmailVerificationToken: async (id: string, tokenHash: string, expiresAt: Date) => {
		assertFutureExpiry(expiresAt);
		return UserModel.findByIdAndUpdate(
			id,
			{ emailVerificationTokenHash: tokenHash, emailVerificationExpiresAt: expiresAt },
			{ new: true, runValidators: true },
		).select(SAFE_USER_SELECT);
	},

	findByEmailVerificationToken: async (tokenHash: string) =>
	UserModel.findOne({
			emailVerificationTokenHash: tokenHash,
			emailVerificationExpiresAt: { $gt: new Date() },
		}).select(`${SAFE_USER_SELECT} +emailVerificationTokenHash +emailVerificationExpiresAt`),

	consumeEmailVerificationToken: async (tokenHash: string) =>
		UserModel.findOneAndUpdate(
			{
				emailVerificationTokenHash: tokenHash,
				emailVerificationExpiresAt: { $gt: new Date() },
			},
			{
				$set: { emailVerified: true },
				$unset: {
					emailVerificationTokenHash: "",
					emailVerificationExpiresAt: "",
				},
			},
			{ new: true, runValidators: true },
		).select(SAFE_USER_SELECT),

	setPasswordResetToken: async (id: string, tokenHash: string, expiresAt: Date) => {
		assertFutureExpiry(expiresAt);
		return UserModel.findByIdAndUpdate(
			id,
			{ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt },
			{ new: true, runValidators: true },
		).select(SAFE_USER_SELECT);
	},

	findByPasswordResetToken: async (tokenHash: string) =>
	UserModel.findOne({
			passwordResetTokenHash: tokenHash,
			passwordResetExpiresAt: { $gt: new Date() },
		}).select(`${SAFE_USER_SELECT} +passwordResetTokenHash +passwordResetExpiresAt`),

	consumePasswordResetToken: async (tokenHash: string, passwordHash: string) =>
		UserModel.findOneAndUpdate(
			{
				passwordResetTokenHash: tokenHash,
				passwordResetExpiresAt: { $gt: new Date() },
			},
			{
				$set: { passwordHash },
				$unset: {
					passwordResetTokenHash: "",
					passwordResetExpiresAt: "",
				},
			},
			{ new: true, runValidators: true },
		).select(SAFE_USER_SELECT),

	deleteById: async (id: string) => {
		return await UserModel.findByIdAndUpdate(
			id,
			{ isActive: false },
			{ new: true, runValidators: true },
		).select(SAFE_USER_SELECT);
	},
};
