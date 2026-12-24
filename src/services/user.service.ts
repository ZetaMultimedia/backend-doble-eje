import { UserModel, USER_ROLE, type NotificationPreferences, type User } from "../models/user.model.js";
import { QueryFilter } from "mongoose";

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
	username?: string;
	passwordHash: string;
	role: USER_ROLE;
	isActive: boolean;
}

export interface UpdateUserData {
	firstName?: string;
	lastName?: string;
	email?: string;
	username?: string;
	passwordHash?: string;
	mustChangePassword?: boolean;
	role?: USER_ROLE;
	isActive?: boolean;
	notificationPreferences?: NotificationPreferences;
	availabilityWeekdays?: number[];
	emailVerified?: boolean;
	emailVerificationTokenHash?: string;
	emailVerificationExpiresAt?: Date;
	passwordResetTokenHash?: string;
	passwordResetExpiresAt?: Date;
	pendingDeletion?: boolean;
	pendingDeletionRequestedAt?: Date | null;
	pendingDeletionRequestedBy?: string | null;
	pendingDeletionReason?: string;
}

export interface UserListFilter {
	search?: string;
	role?: USER_ROLE;
	active?: boolean;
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
	list: async (page: number, limit: number, options: UserListFilter = {}) => {
		const skip = (page - 1) * limit;
		const filter: QueryFilter<User> = {};
		if (options.search?.trim()) {
			const search = options.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			filter.$or = [
				{ firstName: { $regex: search, $options: "i" } },
				{ lastName: { $regex: search, $options: "i" } },
				{ email: { $regex: search, $options: "i" } },
			];
		}
		if (options.role) filter.role = options.role;
		if (options.active !== undefined) filter.isActive = options.active;
		const [users, total] = await Promise.all([
			UserModel.find(filter).select(SAFE_USER_SELECT).sort({ createdAt: -1 }).skip(skip).limit(limit),
			UserModel.countDocuments(filter),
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
	findByUsername: async (username: string) => UserModel.findOne({ username: username.trim().toLowerCase() }),

	create: async (data: CreateUserData | LegacyCreateUserData) => {
		const user = await UserModel.create(normalizeCreateData(data));
		return await UserModel.findById(user._id).select(SAFE_USER_SELECT);
	},

	updateById: async (id: string, data: UpdateUserData) => {
		return await UserModel.findByIdAndUpdate(id, data, {
			returnDocument: "after",
			runValidators: true,
		}).select(SAFE_USER_SELECT);
	},

	setEmailVerificationToken: async (id: string, tokenHash: string, expiresAt: Date) => {
		assertFutureExpiry(expiresAt);
		return UserModel.findByIdAndUpdate(
			id,
			{ emailVerificationTokenHash: tokenHash, emailVerificationExpiresAt: expiresAt },
			{ returnDocument: "after", runValidators: true },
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
			{ returnDocument: "after", runValidators: true },
		).select(SAFE_USER_SELECT),

	setPasswordResetToken: async (id: string, tokenHash: string, expiresAt: Date) => {
		assertFutureExpiry(expiresAt);
		return UserModel.findByIdAndUpdate(
			id,
			{ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt },
			{ returnDocument: "after", runValidators: true },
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
			{ returnDocument: "after", runValidators: true },
		).select(SAFE_USER_SELECT),

	deleteById: async (id: string) => {
		return await UserModel.findByIdAndUpdate(
			id,
			{ isActive: false },
			{ returnDocument: "after", runValidators: true },
		).select(SAFE_USER_SELECT);
	},

	requestDeletion: async (id: string) =>
		UserModel.findByIdAndUpdate(
			id,
			{
				pendingDeletion: true,
				pendingDeletionRequestedAt: new Date(),
				pendingDeletionRequestedBy: id,
				pendingDeletionReason: "Solicitud del titular de la cuenta",
			},
			{ returnDocument: "after", runValidators: true },
		).select(SAFE_USER_SELECT),

	permanentlyDelete: async (id: string) => UserModel.deleteOne({ _id: id }),
};
