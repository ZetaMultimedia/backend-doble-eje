import { Router } from "express";
import { kitControllers } from "../controllers/kit.controller.js";
import { optionalAuth } from "../middleware/auth.middleware.js";
import { validator } from "../middleware/validator.js";
import { kitValidationBody } from "../validators/kit.validator.js";
import { createKitRateLimiter } from "../middleware/security.js";

const kitRouter = Router();

kitRouter.post(
	"/validate",
	createKitRateLimiter(),
	optionalAuth,
	kitValidationBody,
	validator,
	kitControllers.validate,
);

export { kitRouter };
