import { Router } from "express";
import { categoryControllers } from "../controllers/category.controller";
import {categoryIdValidator,
  createCategoryValidator,
  listCategoriesValidator,
  optionalAuth,
  updateCategoryValidator,
} from "../middleware/category.middleware";
import { validator } from "../middleware/validator";
import { authorizeRoles, verifyToken } from "../middleware/jwt";
import { USER_ROLE } from "../models/user.model";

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
