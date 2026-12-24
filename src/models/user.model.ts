import { model, Schema } from "mongoose";
import { NOTIFICATION_CHANNEL, NOTIFICATION_EVENT } from "./notification.model.js";

enum USER_ROLE {
	MASTER_ADMIN = "MASTER_ADMIN",
	ADMIN = "ADMIN",
	CLIENT = "CLIENT",
	DRIVER = "DRIVER",
	CONTRACTOR = "CONTRACTOR",
}

interface User {
	firstName: string;
	lastName: string;
	email: string;
	username?: string;
	passwordHash: string;
	mustChangePassword: boolean;
	role: USER_ROLE;
	isActive: boolean;
	pendingDeletion: boolean;
	pendingDeletionRequestedAt?: Date | null;
	pendingDeletionRequestedBy?: Schema.Types.ObjectId | null;
	pendingDeletionReason?: string;
	emailVerified: boolean;
	emailVerificationTokenHash?: string;
	emailVerificationExpiresAt?: Date;
	passwordResetTokenHash?: string;
	passwordResetExpiresAt?: Date;
	notificationPreferences: NotificationPreferences;
	availabilityWeekdays: number[];
	createdAt: Date;
	updatedAt: Date;
}

interface NotificationPreferences {
	channels: {
		inApp: boolean;
		email: boolean;
		push: boolean;
		whatsapp: boolean;
	};
	events: Record<NOTIFICATION_EVENT, boolean>;
	timezone: string;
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
		mustChangePassword: { type: Boolean, required: true, default: false },
		username: {
			type: String,
			trim: true,
			lowercase: true,
			unique: true,
			sparse: true,
			maxlength: 40,
		},
		pendingDeletion: { type: Boolean, required: true, default: false },
		pendingDeletionRequestedAt: { type: Date, default: null },
		pendingDeletionRequestedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
		pendingDeletionReason: { type: String, trim: true, default: "" },
		emailVerified: { type: Boolean, required: true, default: true },
		emailVerificationTokenHash: { type: String, select: false },
		emailVerificationExpiresAt: { type: Date, select: false },
		passwordResetTokenHash: { type: String, select: false },
		passwordResetExpiresAt: { type: Date, select: false },
		notificationPreferences: {
			channels: {
				inApp: { type: Boolean, default: true },
				email: { type: Boolean, default: true },
				push: { type: Boolean, default: false },
				whatsapp: { type: Boolean, default: false },
			},
			events: Object.fromEntries(
				Object.values(NOTIFICATION_EVENT).map((event) => [event, { type: Boolean, default: true }]),
			),
			timezone: { type: String, trim: true, default: "UTC" },
		},
		availabilityWeekdays: {
			type: [Number],
			default: [],
			validate: {
				validator: (days: number[]) =>
					days.length <= 6 && days.every((day) => Number.isInteger(day) && day >= 1 && day <= 6) &&
					new Set(days).size === days.length,
				message: "Los días disponibles deben ser de lunes a sábado y no repetirse",
			},
		},
	},
	{ timestamps: true },
);

const UserModel = model<User>("User", userSchema, "Users");
export type { NotificationPreferences, User };
export { USER_ROLE, UserModel };
