import { Router } from "express";
import { notificationControllers } from "../controllers/notification.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validateRequest.js";
import {
	notificationIdParam,
	notificationListQuery,
} from "../validators/notification.api.validator.js";

const notificationRouter = Router();

notificationRouter.use(requireAuth);
notificationRouter.get("/", notificationListQuery, validateRequest, notificationControllers.listMine);
notificationRouter.patch("/read-all", notificationControllers.markAllRead);
notificationRouter.patch(
	"/:id/read",
	notificationIdParam,
	validateRequest,
	notificationControllers.markRead,
);

export { notificationRouter };
