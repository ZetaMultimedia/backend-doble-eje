import bcrypt from "bcryptjs";
import { USER_ROLE, type NotificationPreferences } from "../models/user.model.js";
import { userServices } from "../services/user.service.js";
import { emailService } from "../services/email.service.js";
import { createEmailToken, hashEmailToken } from "../utils/emailToken.js";
import { signAccessToken } from "../utils/token.js";

const SALT_ROUNDS = 12;

interface RegisterInput {
	name: string;
	lastname: string;
	email: string;
	password: string;
}

interface UserLike {
	_id: unknown;
	firstName?: string;
	lastName?: string;
	name?: string;
	lastname?: string;
	email: string;
	role?: USER_ROLE | null;
	isActive?: boolean;
	active?: boolean;
}

// Never send passwordHash (or any other internal field) to the client.
function toPublicUser(user: UserLike) {
	return {
		id: String(user._id),
		name: user.firstName ?? user.name ?? "",
		lastname: user.lastName ?? user.lastname ?? "",
		email: user.email,
		role: user.role ?? USER_ROLE.CLIENT,
		active: user.isActive ?? user.active ?? false,
	};
}

function normalizeEmail(email: string) {
	return email.trim().toLowerCase();
}

function hashPassword(password: string) {
	return bcrypt.hash(password, SALT_ROUNDS);
}

export const authUseCases = {
	verifyCurrentPassword: async (userId: string, password: string) => {
		const user = await userServices.findByIdWithPasswordHash(userId);
		if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
			throw new Error("INVALID-PASSWORD");
		}
		return true;
	},

	register: async (input: RegisterInput) => {
		const email = normalizeEmail(input.email);
		const existing = await userServices.findByEmail(email);
		if (existing) throw new Error("EMAIL-IN-USE");

		const user = await userServices.create({
			firstName: input.name.trim(),
			lastName: input.lastname.trim(),
			email,
			passwordHash: await hashPassword(input.password),
			isActive: false,
			role: USER_ROLE.CLIENT,
		});
		// create() reads the user back from the database; it should always exist.
		if (!user) throw new Error("USER-NOT-CREATED");

		const publicUser = toPublicUser(user);
		return { user: publicUser };
	},
	login: async (rawEmail: string, password: string) => {
		const user = await userServices.findByEmail(normalizeEmail(rawEmail));
		// Same error for unknown email and wrong password, so the API does not
		// reveal which emails are registered.
		const validPassword = user
			? await bcrypt.compare(password, user.passwordHash)
			: false;
		const rawUser = user as { isActive?: boolean; active?: boolean } | null;
		const isActive =
			rawUser?.isActive === false || rawUser?.active === false
				? false
				: (rawUser?.isActive ?? rawUser?.active ?? false);
		if (!user || !validPassword) throw new Error("INVALID-CREDENTIALS");
		if (!isActive) throw new Error("USER-INACTIVE");

		const publicUser = toPublicUser(user);
		const session = signAccessToken({ id: publicUser.id, role: publicUser.role });
		return { user: publicUser, ...session };
	},
	me: async (id: string) => {
		const user = await userServices.findById(id);
		if (!user) throw new Error("USER-NOT-FOUND");
		return toPublicUser(user);
	},
	notificationPreferences: async (id: string) => {
		const user = await userServices.findById(id);
		if (!user) throw new Error("USER-NOT-FOUND");
		return user.notificationPreferences;
	},
	updateNotificationPreferences: async (
		id: string,
		changes: Partial<NotificationPreferences>,
	) => {
		const user = await userServices.findById(id);
		if (!user) throw new Error("USER-NOT-FOUND");

		const current = user.notificationPreferences;
		const preferences: NotificationPreferences = {
			channels: { ...current.channels, ...changes.channels },
			events: { ...current.events, ...changes.events },
			timezone: changes.timezone ?? current.timezone,
		};
		const updated = await userServices.updateById(id, { notificationPreferences: preferences });
		if (!updated) throw new Error("USER-NOT-FOUND");
		return updated.notificationPreferences;
	},
	verifyEmail: async (rawToken: string) => {
		const user = await userServices.consumeEmailVerificationToken(hashEmailToken(rawToken));
		if (!user) throw new Error("EMAIL-TOKEN-INVALID");
		return toPublicUser(user);
	},
	requestPasswordReset: async (rawEmail: string) => {
		const user = await userServices.findByEmail(normalizeEmail(rawEmail));
		if (!user) return;

		const { token, tokenHash, expiresAt } = createEmailToken();
		await userServices.setPasswordResetToken(String(user._id), tokenHash, expiresAt);
		const resetUrl = `${process.env.FRONTEND_URL ?? "http://localhost:5173"}/reset-password?token=${encodeURIComponent(token)}`;
		try {
			await emailService.send({
				to: user.email,
				subject: "Restablecé tu contraseña",
				text: `Usá este enlace para restablecer tu contraseña: ${resetUrl}`,
			});
		} catch (error) {
			console.error("No se pudo enviar el email de recuperación", error);
		}
	},
	confirmPasswordReset: async (rawToken: string, password: string) => {
		const passwordHash = await hashPassword(password);
		const user = await userServices.consumePasswordResetToken(
			hashEmailToken(rawToken),
			passwordHash,
		);
		if (!user) throw new Error("PASSWORD-RESET-TOKEN-INVALID");
	},
};

export { hashPassword, normalizeEmail, toPublicUser };
