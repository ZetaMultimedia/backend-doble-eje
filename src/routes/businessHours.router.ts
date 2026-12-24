import { Router } from "express";
import { businessHoursController } from "../controllers/businessHours.controller.js";
import { ADMIN_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { handleValidation } from "../validators/auth.validator.js";
import { updateBusinessHoursBody } from "../validators/businessHours.validator.js";

const businessHoursRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

businessHoursRouter.get("/", ...adminOnly, businessHoursController.get);
businessHoursRouter.patch("/", ...adminOnly, updateBusinessHoursBody, handleValidation, businessHoursController.update);

export { businessHoursRouter };
