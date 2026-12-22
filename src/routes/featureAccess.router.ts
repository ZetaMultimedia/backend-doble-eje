import { Router } from "express";
import { featureAccessControllers } from "../controllers/featureAccess.controller.js";
import { ADMIN_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validateRequest.js";
import {
	featureAccessUpdateBody,
	featureKeyParam,
} from "../validators/featureAccess.validator.js";

const featureAccessRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

featureAccessRouter.get("/", ...adminOnly, featureAccessControllers.list);
featureAccessRouter.patch(
	"/:featureKey",
	...adminOnly,
	featureKeyParam,
	featureAccessUpdateBody,
	validateRequest,
	featureAccessControllers.update,
);

export { featureAccessRouter };
