import { Router } from "express";
import { inquiryControllers } from "../controllers/inquiry.controller.js";
import { ADMIN_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { createContactRateLimiter } from "../middleware/security.js";
import { handleValidation } from "../validators/auth.validator.js";
import {
	createInquiryBody,
	inquiryIdParam,
	listInquiriesQuery,
	updateInquiryBody,
} from "../validators/contact.validator.js";

const contactRouter = Router();
const adminOnly = [requireAuth, requireRoles(...ADMIN_ROLES)];

// Public: the contact form. Rate limited to keep spam out.
contactRouter.post(
	"/",
	createContactRateLimiter(),
	createInquiryBody,
	handleValidation,
	inquiryControllers.create,
);

// Admin and Master Admin: Panel/Consultas.
contactRouter.get("/", adminOnly, listInquiriesQuery, handleValidation, inquiryControllers.list);
contactRouter.get("/:id", adminOnly, inquiryIdParam, handleValidation, inquiryControllers.getById);
contactRouter.patch(
	"/:id",
	adminOnly,
	inquiryIdParam,
	updateInquiryBody,
	handleValidation,
	inquiryControllers.update,
);

export { contactRouter };
