import { Router } from "express";
import { couponControllers } from "../controllers/coupon.controller.js";
import { ADMIN_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { handleValidation } from "../validators/auth.validator.js";
import {
	couponIdParam,
	createCouponBody,
	hardDeletePasswordBody,
	listCouponsQuery,
	updateCouponBody,
	validateCouponBody,
} from "../validators/coupon.validator.js";

const couponRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

// Cualquier usuario con sesión: el carrito y el checkout consultan el descuento.
// Va antes de "/:id" para que "validate" no se confunda con un id.
couponRouter.post("/validate", requireAuth, validateCouponBody, handleValidation, couponControllers.validate);

// Admin y Master Admin: Panel/Promotions.
couponRouter.get("/", adminOnly, listCouponsQuery, handleValidation, couponControllers.list);
couponRouter.get("/:id", adminOnly, couponIdParam, handleValidation, couponControllers.getById);
couponRouter.get("/:id/impact", adminOnly, couponIdParam, handleValidation, couponControllers.impact);
couponRouter.post("/", adminOnly, createCouponBody, handleValidation, couponControllers.create);
couponRouter.patch("/:id", adminOnly, couponIdParam, updateCouponBody, handleValidation, couponControllers.update);
couponRouter.delete(
	"/:id",
	...adminOnly,
	couponIdParam,
	hardDeletePasswordBody,
	handleValidation,
	couponControllers.delete,
);

export { couponRouter };
