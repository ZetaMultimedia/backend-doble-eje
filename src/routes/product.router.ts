import { Router } from "express";
import { productControllers } from "../controllers/product.controller.js";
import {
	ADMIN_ROLES,
	requireAuth,
	requireRoles,
} from "../middleware/auth.middleware.js";
import { handleValidation } from "../validators/auth.validator.js";
import {
	createProductBody,
	keepValidatedBody,
	listProductsQuery,
	productIdParam,
	updateProductBody,
} from "../validators/product.validator.js";

const productRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

// Public
productRouter.get(
	"/",
	listProductsQuery,
	handleValidation,
	productControllers.list,
);
productRouter.get(
	"/:id",
	productIdParam,
	handleValidation,
	productControllers.getById,
);

// Admin and Master Admin
productRouter.post(
	"/",
	adminOnly,
	createProductBody,
	handleValidation,
	keepValidatedBody,
	productControllers.create,
);
productRouter.patch(
	"/:id",
	adminOnly,
	productIdParam,
	updateProductBody,
	handleValidation,
	keepValidatedBody,
	productControllers.update,
);
productRouter.delete(
	"/:id",
	adminOnly,
	productIdParam,
	handleValidation,
	productControllers.remove,
);

export { productRouter };
