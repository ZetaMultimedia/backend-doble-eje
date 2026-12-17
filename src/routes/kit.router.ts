import { Router } from "express";
import { kitControllers } from "../controllers/kit.controller.js";
import { ADMIN_ROLES, optionalAuth, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { createKitRateLimiter } from "../middleware/security.js";
import { validator } from "../middleware/validator.js";
import { handleValidation } from "../validators/auth.validator.js";
import {
	createKitBody,
	kitIdParam,
	kitValidationBody,
	listKitsQuery,
	updateKitBody,
} from "../validators/kit.validator.js";

const kitRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

// Public: checks a selection against a kit rule and returns the total.
kitRouter.post(
	"/validate",
	createKitRateLimiter(),
	optionalAuth,
	kitValidationBody,
	validator,
	kitControllers.validate,
);

// Public: active kit rules for Page/Kit (admins: ?includeInactive=true).
kitRouter.get("/", optionalAuth, listKitsQuery, handleValidation, kitControllers.list);
kitRouter.get("/:id", optionalAuth, kitIdParam, handleValidation, kitControllers.getById);

// Admin and Master Admin: rules are edited from Panel/Catalog.
kitRouter.post("/", adminOnly, createKitBody, handleValidation, kitControllers.create);
kitRouter.patch("/:id", adminOnly, kitIdParam, updateKitBody, handleValidation, kitControllers.update);
kitRouter.delete("/:id", adminOnly, kitIdParam, handleValidation, kitControllers.deactivate);

export { kitRouter };
