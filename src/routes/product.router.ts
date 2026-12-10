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
	imagePublicIdQuery,
} from "../validators/product.validator.js";
import { productImageControllers } from "../controllers/productImage.controller.js";
import { uploadImages, uploadSingleImage } from "../middleware/upload.middleware.js";

const productRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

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
productRouter.post(
	"/:id/images",
	adminOnly,
	productIdParam,
	handleValidation,
	uploadImages,
	productImageControllers.add,
);
productRouter.put(
	"/:id/images",
	adminOnly,
	productIdParam,
	imagePublicIdQuery,
	handleValidation,
	uploadSingleImage,
	productImageControllers.replace,
);
productRouter.delete(
	"/:id/images",
	adminOnly,
	productIdParam,
	imagePublicIdQuery,
	handleValidation,
	productImageControllers.remove,
);

export { productRouter };
