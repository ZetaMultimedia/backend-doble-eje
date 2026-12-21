import { Router } from "express";
import { authControllers } from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { createAuthRateLimiter } from "../middleware/security.js";
import { notificationPreferencesBody } from "../validators/notification.validator.js";
import {
	handleValidation,
	loginValidator,
	registerValidator,
} from "../validators/auth.validator.js";

const authRouter = Router();
const authRateLimiter = createAuthRateLimiter();

authRouter.post(
	"/register",
	authRateLimiter,
	registerValidator,
	handleValidation,
	authControllers.register,
);
authRouter.post(
	"/login",
	authRateLimiter,
	loginValidator,
	handleValidation,
	authControllers.login,
);
authRouter.post("/logout", authControllers.logout);
authRouter.get("/me", requireAuth, authControllers.me);
authRouter.get("/notification-preferences", requireAuth, authControllers.notificationPreferences);
authRouter.patch(
	"/notification-preferences",
	requireAuth,
	notificationPreferencesBody,
	handleValidation,
	authControllers.updateNotificationPreferences,
);

export { authRouter };
