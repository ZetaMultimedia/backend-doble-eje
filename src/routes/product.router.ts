import { Router } from "express";
import { productControllers } from "../controllers/product.controller.js";
import {
	ADMIN_ROLES,
	optionalAuth,
	requireAuth,
	requireRoles,
} from "../middleware/auth.middleware.js";
import { handleValidation } from "../validators/auth.validator.js";
import { uploadProductImage } from "../middleware/productImage.middleware.js";
import {
	compatibleQuery,
	createProductBody,
	includeInactiveQuery,
	hardDeleteBody,
	keepValidatedBody,
	listProductsQuery,
	productIdParam,
	topSellingQuery,
	updateProductBody,
} from "../validators/product.validator.js";

const productRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

// Public. With an Admin or Master Admin session, ?includeInactive=true also
// returns inactive products (for the admin panel).
productRouter.get(
	"/",
	optionalAuth,
	listProductsQuery,
	handleValidation,
	productControllers.list,
);
productRouter.get(
	"/top-selling",
	topSellingQuery,
	handleValidation,
	productControllers.topSelling,
);
// Public: products that can go in the same kit (Page/Kit).
productRouter.get(
	"/:id/compatible",
	productIdParam,
	compatibleQuery,
	handleValidation,
	productControllers.compatible,
);
productRouter.get(
	"/:id",
	optionalAuth,
	productIdParam,
	includeInactiveQuery,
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
productRouter.post(
	"/:id/duplicate",
	adminOnly,
	productIdParam,
	handleValidation,
	productControllers.duplicate,
);
productRouter.post("/:id/images", adminOnly, productIdParam, uploadProductImage, productControllers.uploadImage);
productRouter.delete("/:id/images/:public_id", adminOnly, productIdParam, productControllers.removeImage);
productRouter.delete(
	"/:id/permanent",
	adminOnly,
	productIdParam,
	hardDeleteBody,
	handleValidation,
	productControllers.permanentDelete,
);
productRouter.delete(
	"/:id",
	adminOnly,
	productIdParam,
	handleValidation,
	productControllers.remove,
);

export { productRouter };
