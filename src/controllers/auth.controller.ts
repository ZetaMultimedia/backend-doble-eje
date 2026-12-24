import { Request, Response } from "express";
import { AUTH_COOKIE_NAME, getAuthCookieOptions } from "../config/auth.config.js";
import { authUseCases } from "../useCases/auth.useCases.js";
import { matchedData } from "express-validator";

function setSessionCookie(res: Response, token: string, expiresAt: Date, rememberMe: boolean) {
	res.cookie(AUTH_COOKIE_NAME, token, {
		...getAuthCookieOptions(),
		...(rememberMe && { maxAge: Math.max(expiresAt.getTime() - Date.now(), 0) }),
	});
}

function errorCode(error: unknown) {
	return error instanceof Error ? error.message : undefined;
}

export const authControllers = {
	register: async (req: Request, res: Response) => {
		try {
			const { user } = await authUseCases.register(req.body);
			return res.status(201).json({
				user,
				message: "Cuenta pendiente de activación por un administrador",
			});
		} catch (error) {
			if (errorCode(error) === "EMAIL-IN-USE") {
				return res.status(409).json({ message: "El email ya está registrado" });
			}
			console.error("Error en register", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	login: async (req: Request, res: Response) => {
		try {
			const { user, token, expiresAt } = await authUseCases.login(
				req.body.email,
				req.body.password,
			);
			setSessionCookie(res, token, expiresAt, req.body.rememberMe === true);
			return res.status(200).json({ user });
		} catch (error) {
			if (errorCode(error) === "INVALID-CREDENTIALS") {
				return res
					.status(401)
					.json({ message: "Email o contraseña incorrectos" });
			}
			if (errorCode(error) === "USER-INACTIVE") {
				return res.status(403).json({ message: "Usuario inactivo" });
			}
			console.error("Error en login", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	// Idempotent: it always clears the cookie, even if the session already expired.
	logout: (_req: Request, res: Response) => {
		res.clearCookie(AUTH_COOKIE_NAME, getAuthCookieOptions());
		return res.status(204).send();
	},
	me: async (req: Request, res: Response) => {
		try {
			const user = await authUseCases.me(req.user!.id);
			return res.status(200).json({ user });
		} catch (error) {
			if (errorCode(error) === "USER-NOT-FOUND") {
				return res.status(404).json({ message: "Usuario no encontrado" });
			}
			console.error("Error en me", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	updateProfile: async (req: Request, res: Response) => {
		try {
			const changes = {
				firstName: req.body.firstName,
				lastName: req.body.lastName,
				username: req.body.username,
				email: req.body.email,
				password: req.body.password,
			};
			const user = await authUseCases.updateProfile(req.user!.id, changes);
			return res.status(200).json({ user });
		} catch (error) {
			if (errorCode(error) === "USER-NOT-FOUND") return res.status(404).json({ message: "Usuario no encontrado" });
			if (errorCode(error) === "EMAIL-IN-USE") return res.status(409).json({ message: "El email ya está registrado" });
			console.error("Error al actualizar perfil", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	requestAccountDeletion: async (req: Request, res: Response) => {
		try {
			const result = await authUseCases.requestAccountDeletion(req.user!.id);
			return res.status(202).json({ deletion: result });
		} catch (error) {
			if (errorCode(error) === "USER-NOT-FOUND") return res.status(404).json({ message: "Usuario no encontrado" });
			console.error("Error al solicitar eliminación de cuenta", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	notificationPreferences: async (req: Request, res: Response) => {
		try {
			const preferences = await authUseCases.notificationPreferences(req.user!.id);
			return res.status(200).json({ preferences });
		} catch (error) {
			if (errorCode(error) === "USER-NOT-FOUND") {
				return res.status(404).json({ message: "Usuario no encontrado" });
			}
			console.error("Error al obtener preferencias de notificación", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	updateNotificationPreferences: async (req: Request, res: Response) => {
		try {
			const changes = matchedData(req, { locations: ["body"] });
			const preferences = await authUseCases.updateNotificationPreferences(
				req.user!.id,
				changes,
			);
			return res.status(200).json({ preferences });
		} catch (error) {
			if (errorCode(error) === "USER-NOT-FOUND") {
				return res.status(404).json({ message: "Usuario no encontrado" });
			}
			console.error("Error al actualizar preferencias de notificación", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	availabilityPreferences: async (req: Request, res: Response) => {
		try {
			const weekdays = await authUseCases.availabilityPreferences(req.user!.id);
			return res.status(200).json({ weekdays });
		} catch (error) {
			if (errorCode(error) === "USER-NOT-FOUND") return res.status(404).json({ message: "Usuario no encontrado" });
			console.error("Error al obtener disponibilidad", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	updateAvailabilityPreferences: async (req: Request, res: Response) => {
		try {
			const { weekdays } = matchedData(req, { locations: ["body"] }) as { weekdays: number[] };
			const updated = await authUseCases.updateAvailabilityPreferences(req.user!.id, weekdays);
			return res.status(200).json({ weekdays: updated });
		} catch (error) {
			if (errorCode(error) === "USER-NOT-FOUND") return res.status(404).json({ message: "Usuario no encontrado" });
			console.error("Error al actualizar disponibilidad", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	verifyEmail: async (req: Request, res: Response) => {
		try {
			const { token } = matchedData(req, { locations: ["body"] });
			await authUseCases.verifyEmail(token);
			return res.status(200).json({ message: "Email verificado" });
		} catch (error) {
			if (errorCode(error) === "EMAIL-TOKEN-INVALID") {
				return res.status(400).json({ message: "El token es inválido o expiró" });
			}
			console.error("Error al verificar email", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
	requestPasswordReset: async (req: Request, res: Response) => {
		const message = "Si la cuenta existe, recibirás instrucciones para restablecer la contraseña";
		try {
			const { email } = matchedData(req, { locations: ["body"] });
			await authUseCases.requestPasswordReset(email);
			return res.status(202).json({ message });
		} catch (error) {
			console.error("Error al solicitar recuperación de contraseña", error);
			return res.status(202).json({ message });
		}
	},
	confirmPasswordReset: async (req: Request, res: Response) => {
		try {
			const { token, password } = matchedData(req, { locations: ["body"] });
			await authUseCases.confirmPasswordReset(token, password);
			return res.status(200).json({ message: "Contraseña actualizada" });
		} catch (error) {
			if (errorCode(error) === "PASSWORD-RESET-TOKEN-INVALID") {
				return res.status(400).json({ message: "El token es inválido o expiró" });
			}
			console.error("Error al restablecer contraseña", error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	},
};
