import { Router } from "express";
import { categoryControllers } from "../controllers/category.controller.js";
import {categoryIdValidator,
  createCategoryValidator,
  listCategoriesValidator,
  optionalAuth,
  updateCategoryValidator,
} from "../middleware/category.middleware.js";
import { validator } from "../middleware/validator.js";
import { authorizeRoles, verifyToken } from "../middleware/jwt.js";
import { USER_ROLE } from "../models/user.model.js";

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
  verifyToken,
  authorizeRoles(USER_ROLE.ADMIN),
  createCategoryValidator,
  validator,
  categoryControllers.create,
);
categoryRouter.patch(
  "/:id",
  verifyToken,
  authorizeRoles(USER_ROLE.ADMIN),
  updateCategoryValidator,
  validator,
  categoryControllers.update,
);
categoryRouter.delete(
  "/:id",
  verifyToken,
  authorizeRoles(USER_ROLE.ADMIN),
  categoryIdValidator,
  validator,
  categoryControllers.delete,
);

export { categoryRouter };
