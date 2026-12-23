import bcrypt from "bcryptjs";
import { isValidObjectId } from "mongoose";
import { USER_ROLE, UserModel } from "../models/user.model.js";
import { userServices } from "../services/user.service.js";
import { OrderModel } from "../models/order.model.js";
import { DeliveryLocationModel } from "../models/destination.models.js";
import { InquiryModel } from "../models/inquiry.model.js";
import { NotificationModel } from "../models/notification.model.js";
import { CouponModel } from "../models/coupon.model.js";
import { ProductModel } from "../models/product.model.js";
import { CategoryModel } from "../models/category.model.js";
import { ZoneModel } from "../models/zone.model.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const SALT_ROUNDS = 10;
const ASSIGNABLE_ROLES = [USER_ROLE.ADMIN, USER_ROLE.CLIENT, USER_ROLE.DRIVER, USER_ROLE.CONTRACTOR] as const;

function assertAssignableRole(role: USER_ROLE | undefined) {
	if (role === undefined) return;
	if (!ASSIGNABLE_ROLES.includes(role as (typeof ASSIGNABLE_ROLES)[number])) {
		throw new Error("ROLE-NOT-ASSIGNABLE");
	}
}

function parsePositiveInt(
	value: unknown,
	fallback: number,
	field: "page" | "limit",
): number {
	if (value === undefined || value === "") return fallback;
	if (typeof value !== "string" && typeof value !== "number") {
		throw new Error("INVALID-PAGINATION");
	}
	const raw = String(value).trim();
	if (!/^\d+$/.test(raw)) throw new Error("INVALID-PAGINATION");
	const parsed = Number(raw);
	if (!Number.isInteger(parsed) || parsed < 1) {
		throw new Error("INVALID-PAGINATION");
	}
	if (field === "limit" && parsed > MAX_LIMIT) {
		throw new Error("INVALID-PAGINATION");
	}
	return parsed;
}

function assertValidId(id: string) {
	if (!isValidObjectId(id)) throw new Error("INVALID-USER-ID");
}

function normalizeEmail(email: string) {
	return email.trim().toLowerCase();
}

function isMongoDuplicateError(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		(error as { code?: unknown }).code === 11000
	);
}

export interface CreateUserInput {
	firstName: string;
	lastName: string;
	email: string;
	password: string;
	role?: USER_ROLE;
	isActive?: boolean;
}

export interface UpdateUserInput {
	firstName?: string;
	lastName?: string;
	email?: string;
	password?: string;
	role?: USER_ROLE;
	isActive?: boolean;
}

export const userUseCases = {
	list: async (query: { page?: unknown; limit?: unknown; search?: unknown; role?: unknown; active?: unknown }) => {
		const page = parsePositiveInt(query.page, DEFAULT_PAGE, "page");
		const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, "limit");

		const active =
			query.active === true || query.active === "true"
				? true
				: query.active === false || query.active === "false"
					? false
					: undefined;
		const { users, total } = await userServices.list(page, limit, {
			search: typeof query.search === "string" ? query.search : undefined,
			role: typeof query.role === "string" ? query.role as USER_ROLE : undefined,
			active,
		});
		const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

		return {
			users,
			pagination: {
				page,
				limit,
				total,
				totalPages,
			},
		};
	},

	forcePasswordChange: async (id: string, requesterId: string) => {
		assertValidId(id);
		if (id === requesterId) throw new Error("CANNOT-RESET-SELF");
		const user = await userServices.findById(id);
		if (!user) throw new Error("USER-NOT-FOUND");
		if (user.role === USER_ROLE.MASTER_ADMIN) throw new Error("CANNOT-RESET-MASTER-ADMIN");
		const updated = await userServices.updateById(id, { mustChangePassword: true });
		if (!updated) throw new Error("USER-NOT-FOUND");
		return updated;
	},

	getById: async (id: string) => {
		assertValidId(id);
		const user = await userServices.findById(id);
		if (!user) throw new Error("USER-NOT-FOUND");
		return user;
	},

	create: async (input: CreateUserInput) => {
		assertAssignableRole(input.role);
		const email = normalizeEmail(input.email);
		const existing = await userServices.findByEmail(email);
		if (existing) throw new Error("EMAIL-ALREADY-IN-USE");

		const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

		try {
			const created = await userServices.create({
				firstName: input.firstName.trim(),
				lastName: input.lastName.trim(),
				email,
				passwordHash,
				role: input.role ?? USER_ROLE.CLIENT,
				isActive: input.isActive ?? true,
			});
			return created;
		} catch (error) {
			if (isMongoDuplicateError(error)) throw new Error("EMAIL-ALREADY-IN-USE");
			throw error;
		}
	},

	updateById: async (id: string, input: UpdateUserInput, requesterId: string) => {
		assertValidId(id);
		const current = await userServices.findById(id);
		if (!current) throw new Error("USER-NOT-FOUND");

		if (id === requesterId) {
			if (input.isActive === false) throw new Error("CANNOT-DEACTIVATE-SELF");
			if (input.role && input.role !== USER_ROLE.MASTER_ADMIN) {
				throw new Error("CANNOT-DEMOTE-SELF");
			}
		}

		if (current.role === USER_ROLE.MASTER_ADMIN) {
			if (input.role && input.role !== USER_ROLE.MASTER_ADMIN) {
				throw new Error("CANNOT-DEMOTE-MASTER-ADMIN");
			}
			if (input.isActive === false) {
				throw new Error("CANNOT-DEACTIVATE-MASTER-ADMIN");
			}
		} else {
			assertAssignableRole(input.role);
		}

		const data: UpdateUserInput & { passwordHash?: string } = {};
		if (input.firstName !== undefined) data.firstName = input.firstName.trim();
		if (input.lastName !== undefined) data.lastName = input.lastName.trim();
		if (input.role !== undefined) data.role = input.role;
		if (input.isActive !== undefined) data.isActive = input.isActive;

		if (input.email !== undefined) {
			const email = normalizeEmail(input.email);
			const existing = await userServices.findByEmail(email);
			if (existing && String(existing._id) !== id) {
				throw new Error("EMAIL-ALREADY-IN-USE");
			}
			data.email = email;
		}

		if (input.password !== undefined) {
			data.passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
		}

		try {
			const updated = await userServices.updateById(id, data);
			if (!updated) throw new Error("USER-NOT-FOUND");
			return updated;
		} catch (error) {
			if (isMongoDuplicateError(error)) throw new Error("EMAIL-ALREADY-IN-USE");
			throw error;
		}
	},

	deleteById: async (id: string, requesterId: string) => {
		assertValidId(id);
		if (id === requesterId) throw new Error("CANNOT-DELETE-SELF");
		const user = await userServices.findById(id);
		if (!user) throw new Error("USER-NOT-FOUND");
		if (user.role === USER_ROLE.MASTER_ADMIN) {
			throw new Error("CANNOT-DEACTIVATE-MASTER-ADMIN");
		}
		if (!user.isActive) throw new Error("USER-ALREADY-INACTIVE");
		const deactivated = await userServices.deleteById(id);
		if (!deactivated) throw new Error("USER-NOT-FOUND");
		return deactivated;
	},

	permanentlyDelete: async (id: string, requesterId: string) => {
		assertValidId(id);
		if (id === requesterId) throw new Error("CANNOT-DELETE-SELF");
		const user = await userServices.findById(id);
		if (!user) throw new Error("USER-NOT-FOUND");
		if (user.role === USER_ROLE.MASTER_ADMIN) throw new Error("CANNOT-DELETE-MASTER-ADMIN");

		const [
			orders,
			locations,
			inquiries,
			notifications,
			coupons,
			products,
			userAuditReferences,
			categoryAuditReferences,
			zoneAuditReferences,
		] = await Promise.all([
			OrderModel.countDocuments({
				$or: [
					{ user_id: id },
					{ "payment_history.by": id },
					{ "receipt.uploaded_by": id },
					{ "history.by": id },
				],
			}),
			DeliveryLocationModel.countDocuments({ user: id } as never),
			InquiryModel.countDocuments({ userId: id } as never),
			NotificationModel.countDocuments({ userId: id } as never),
			CouponModel.countDocuments({
				$or: [{ userId: id }, { pendingDeletionRequestedBy: id }],
			} as never),
			ProductModel.countDocuments({
				$or: [{ createdBy_id: id }, { pendingDeletionRequestedBy: id }],
			} as never),
			UserModel.countDocuments({ pendingDeletionRequestedBy: id } as never),
			CategoryModel.countDocuments({ pendingDeletionRequestedBy: id } as never),
			ZoneModel.countDocuments({ pendingDeletionRequestedBy: id } as never),
		]);
		if (
			orders > 0 ||
			locations > 0 ||
			inquiries > 0 ||
			notifications > 0 ||
			coupons > 0 ||
			products > 0 ||
			userAuditReferences > 0 ||
			categoryAuditReferences > 0 ||
			zoneAuditReferences > 0
		) {
			throw new Error("USER-HAS-REFERENCES");
		}

		const result = await userServices.permanentlyDelete(id);
		if (result.deletedCount !== 1) throw new Error("USER-NOT-FOUND");
		return true;
	},
};

export { MAX_LIMIT };
