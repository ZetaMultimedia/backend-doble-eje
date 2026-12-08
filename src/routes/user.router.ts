import { Router } from "express";
import { query } from "express-validator";
import { authorizeRoles, verifyToken } from "../middleware/jwt.js";
import { validateRequest } from "../middleware/validateRequest.js";
import { userControllers } from "../controllers/user.controller.js";
import { USER_ROLE } from "../models/user.model.js";
import { MAX_LIMIT } from "../useCases/user.useCases.js";

const userRouter = Router();

userRouter.use(verifyToken, authorizeRoles(USER_ROLE.MASTER_ADMIN));

userRouter.get(
	"/",
	[
		query("page")
			.optional()
			.isInt({ min: 1 })
			.withMessage("page debe ser un entero mayor o igual a 1")
			.toInt(),
		query("limit")
			.optional()
			.isInt({ min: 1, max: MAX_LIMIT })
			.withMessage(`limit debe ser un entero entre 1 y ${MAX_LIMIT}`)
			.toInt(),
	],
	validateRequest,
	userControllers.list,
);

export { userRouter };
