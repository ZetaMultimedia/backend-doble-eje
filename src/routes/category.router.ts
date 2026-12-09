import { Router } from "express";
import { authorizeRoles, verifyToken } from "../middleware/jwt.js";
import { USER_ROLE } from "../models/user.model.js";
import { validator } from "../middleware/validator.js";
import { categoryControllers } from "../controllers/category.controller.js";
import { createCategoryValidator } from "../middleware/category.middleware.js";

const categoryRouter = Router();

categoryRouter.get("/", categoryControllers.list);
categoryRouter.post(
  "/",
  verifyToken,
  authorizeRoles(USER_ROLE.ADMIN),
  createCategoryValidator,
  validator,
  categoryControllers.create,
);
categoryRouter.get("/:id", categoryControllers.getById);
categoryRouter.patch(
  "/:id",
  verifyToken,
  authorizeRoles(USER_ROLE.ADMIN),
  categoryControllers.update,
);
categoryRouter.delete(
  "/:id",
  verifyToken,
  authorizeRoles(USER_ROLE.ADMIN),
  categoryControllers.delete,
);

export { categoryRouter };
