import { Router } from "express";
import { zoneControllers } from "../controllers/zone.controller.js";
import { ADMIN_ROLES, optionalAuth, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { handleValidation } from "../validators/auth.validator.js";
import {
	createZoneBody,
	listZonesQuery,
	lookupQuery,
	updateZoneBody,
	zoneIdParam,
	hardDeletePasswordBody,
} from "../validators/zone.validator.js";

const zoneRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

// Public: active zones and their delivery days (checkout map). Admins can
// add ?includeInactive=true.
zoneRouter.get("/", optionalAuth, listZonesQuery, handleValidation, zoneControllers.list);
// Public: which zone serves a point (?lat=&lng=). { zone: null } when none.
zoneRouter.get("/lookup", lookupQuery, handleValidation, zoneControllers.lookup);

// Admin and Master Admin: Panel/Distribuciones.
zoneRouter.get("/:id", adminOnly, zoneIdParam, handleValidation, zoneControllers.getById);
zoneRouter.post("/", adminOnly, createZoneBody, handleValidation, zoneControllers.create);
zoneRouter.patch("/:id", adminOnly, zoneIdParam, updateZoneBody, handleValidation, zoneControllers.update);
zoneRouter.delete(
	"/:id",
	...adminOnly,
	zoneIdParam,
	hardDeletePasswordBody,
	handleValidation,
	zoneControllers.delete,
);

export { zoneRouter };
