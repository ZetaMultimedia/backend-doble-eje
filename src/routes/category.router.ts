import { Router } from "express";
import { categoryControllers } from "../controllers/category.controller.js";
import {categoryIdValidator,
   createCategoryValidator,
   hardDeletePasswordValidator,
  listCategoriesValidator,
  updateCategoryValidator,
} from "../middleware/category.middleware.js";
import { validator } from "../middleware/validator.js";
import {
  ADMIN_ROLES,
  optionalAuth,
  requireAuth,
  requireRoles,
} from "../middleware/auth.middleware.js";

const categoryRouter = Router();

categoryRouter.get(
  "/",
  optionalAuth,
  listCategoriesValidator,
  validator,
  categoryControllers.list,
);
categoryRouter.get(
	"/:id",
	optionalAuth,
	categoryIdValidator,
	validator,
	categoryControllers.getById,
);

categoryRouter.post(
  "/",
  requireAuth,
  requireRoles(...ADMIN_ROLES),
  createCategoryValidator,
  validator,
  categoryControllers.create,
);
categoryRouter.patch(
  "/:id",
  requireAuth,
  requireRoles(...ADMIN_ROLES),
  updateCategoryValidator,
  validator,
  categoryControllers.update,
);
categoryRouter.delete(
  "/:id",
  requireAuth,
  requireRoles(...ADMIN_ROLES),
  categoryIdValidator,
  hardDeletePasswordValidator,
  validator,
  categoryControllers.delete,
);

export { categoryRouter };
