import { Router } from "express";
import { authControllers } from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { createAuthRateLimiter } from "../middleware/security.js";
import { notificationPreferencesBody } from "../validators/notification.validator.js";
import {
	handleValidation,
	emailTokenValidator,
	loginValidator,
	passwordResetConfirmValidator,
	passwordResetRequestValidator,
	registerValidator,
	profileUpdateValidator,
	accountDeletionRequestValidator,
} from "../validators/auth.validator.js";
import { deliveryLocationControllers } from "../controllers/deliveryLocation.controller.js";
import { deliveryLocationBodyValidator } from "../validators/deliveryLocation.validator.js";
import { availabilityPreferencesBody } from "../validators/availabilityPreferences.validator.js";

const authRouter = Router();
const authRateLimiter = createAuthRateLimiter();
const passwordResetRequestRateLimiter = createAuthRateLimiter(5);
const passwordResetConfirmRateLimiter = createAuthRateLimiter(10);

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
authRouter.patch("/me", requireAuth, profileUpdateValidator, handleValidation, authControllers.updateProfile);
authRouter.post(
	"/deletion-request",
	requireAuth,
	accountDeletionRequestValidator,
	handleValidation,
	authControllers.requestAccountDeletion,
);
authRouter.get("/delivery-location", requireAuth, deliveryLocationControllers.get);
authRouter.put(
	"/delivery-location",
	requireAuth,
	deliveryLocationBodyValidator,
	handleValidation,
	deliveryLocationControllers.upsert,
);
authRouter.get("/notification-preferences", requireAuth, authControllers.notificationPreferences);
authRouter.patch(
	"/notification-preferences",
	requireAuth,
	notificationPreferencesBody,
	handleValidation,
	authControllers.updateNotificationPreferences,
);
authRouter.get("/availability-preferences", requireAuth, authControllers.availabilityPreferences);
authRouter.patch(
	"/availability-preferences",
	requireAuth,
	availabilityPreferencesBody,
	handleValidation,
	authControllers.updateAvailabilityPreferences,
);
authRouter.post(
	"/verify-email",
	emailTokenValidator,
	handleValidation,
	authControllers.verifyEmail,
);
authRouter.post(
	"/password-reset/request",
	passwordResetRequestRateLimiter,
	passwordResetRequestValidator,
	handleValidation,
	authControllers.requestPasswordReset,
);
authRouter.post(
	"/password-reset/confirm",
	passwordResetConfirmRateLimiter,
	passwordResetConfirmValidator,
	handleValidation,
	authControllers.confirmPasswordReset,
);

export { authRouter };
