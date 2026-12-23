import multer from "multer";
import { NextFunction, Request, Response, Router } from "express";
import { inquiryAttachmentUploadConfig } from "../config/cloudinary.js";
import { inquiryControllers } from "../controllers/inquiry.controller.js";
import { ADMIN_ROLES, OPERATIONAL_ROLES, optionalAuth, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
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
const inquiryUpload = multer({
	storage: multer.memoryStorage(),
	limits: {
		files: inquiryAttachmentUploadConfig.maxFiles,
		fileSize: inquiryAttachmentUploadConfig.maxBytes,
	},
}).array("attachments", inquiryAttachmentUploadConfig.maxFiles);

function parseInquiryUpload(req: Request, res: Response, next: NextFunction) {
	inquiryUpload(req, res, (error: unknown) => {
		if (error instanceof multer.MulterError) {
			const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
			return res.status(status).json({ message: "Archivo adjunto inválido" });
		}
		if (error) return next(error);
		next();
	});
}

// Public: the contact form. Rate limited to keep spam out.
contactRouter.post(
	"/",
	createContactRateLimiter(),
	optionalAuth,
	parseInquiryUpload,
	createInquiryBody,
	handleValidation,
	inquiryControllers.create,
);

// Admin and Master Admin: Panel/Consultas.
contactRouter.get("/", requireAuth, requireRoles(...OPERATIONAL_ROLES), listInquiriesQuery, handleValidation, inquiryControllers.list);
contactRouter.get(
	"/:id/attachments/:attachmentIndex",
	requireAuth,
	inquiryIdParam,
	handleValidation,
	inquiryControllers.getAttachment,
);
contactRouter.get("/:id", requireAuth, requireRoles(...OPERATIONAL_ROLES), inquiryIdParam, handleValidation, inquiryControllers.getById);
contactRouter.patch(
	"/:id",
	adminOnly,
	inquiryIdParam,
	updateInquiryBody,
	handleValidation,
	inquiryControllers.update,
);

export { contactRouter };
