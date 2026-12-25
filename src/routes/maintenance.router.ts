import { Router } from "express";
import { maintenanceControllers } from "../controllers/maintenance.controller.js";
import { ADMIN_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";

const maintenanceRouter = Router();

maintenanceRouter.get(
	"/stale-data",
	requireAuth,
	requireRoles(...ADMIN_ROLES),
	maintenanceControllers.staleData,
);
maintenanceRouter.get(
	"/product-images/orphans",
	requireAuth,
	requireRoles(...ADMIN_ROLES),
	maintenanceControllers.productImageOrphans,
);
maintenanceRouter.get(
	"/product-images/status",
	requireAuth,
	requireRoles(...ADMIN_ROLES),
	maintenanceControllers.productImageStatus,
);
maintenanceRouter.get(
	"/product-images/inventory",
	requireAuth,
	requireRoles(...ADMIN_ROLES),
	maintenanceControllers.productImageInventory,
);

export { maintenanceRouter };
