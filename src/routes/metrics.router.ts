import { Router } from "express";
import { metricsControllers } from "../controllers/metrics.controller.js";
import { ADMIN_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { handleValidation } from "../validators/auth.validator.js";
import { metricsQuery } from "../validators/metrics.validator.js";

const metricsRouter = Router();

// Solo Admin y Master Admin.
metricsRouter.use(requireAuth, requireRoles(...ADMIN_ROLES));

metricsRouter.get("/summary", metricsQuery, handleValidation, metricsControllers.summary);
metricsRouter.get("/zones", metricsQuery, handleValidation, metricsControllers.zones);
metricsRouter.get("/activity", metricsQuery, handleValidation, metricsControllers.activity);
metricsRouter.get("/customers", metricsQuery, handleValidation, metricsControllers.customers);
metricsRouter.get("/products", metricsQuery, handleValidation, metricsControllers.products);

export { metricsRouter };