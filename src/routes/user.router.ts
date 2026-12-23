import { Router } from "express";
import { ADMIN_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validateRequest.js";
import {
	createUserValidation,
	listUsersValidation,
	updateUserValidation,
	hardDeleteUserValidation,
	userIdParamValidation,
} from "../middleware/user.middleware.js";
import { userControllers } from "../controllers/user.controller.js";
import { USER_ROLE } from "../models/user.model.js";

const userRouter = Router();

userRouter.use(requireAuth, requireRoles(...ADMIN_ROLES));

userRouter.get("/", listUsersValidation, validateRequest, userControllers.list);
userRouter.get(
	"/:id",
	userIdParamValidation,
	validateRequest,
	userControllers.getById,
);
userRouter.post("/", createUserValidation, validateRequest, userControllers.create);
userRouter.patch(
	"/:id",
	updateUserValidation,
	validateRequest,
	userControllers.update,
);
userRouter.post(
	"/:id/password-reset",
	userIdParamValidation,
	validateRequest,
	userControllers.resetPassword,
);
userRouter.delete(
	"/:id",
	userIdParamValidation,
	validateRequest,
	userControllers.remove,
);
userRouter.delete(
	"/:id/permanent",
	hardDeleteUserValidation,
	validateRequest,
	userControllers.permanentRemove,
);

export { userRouter };
