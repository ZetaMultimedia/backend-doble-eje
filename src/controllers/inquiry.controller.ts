import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { ADMIN_ROLES } from "../middleware/auth.middleware.js";
import { inquiryAttachmentStorage } from "../services/inquiryAttachmentStorage.service.js";
import { inquiryUseCases } from "../useCases/inquiry.useCases.js";

const ATTACHMENT_VALIDATION_ERRORS = new Set([
	"INQUIRY-ATTACHMENT-EMPTY",
	"INQUIRY-ATTACHMENT-SIZE-MISMATCH",
	"INQUIRY-ATTACHMENT-INVALID-TYPE",
	"INQUIRY-ATTACHMENT-TOO-MANY",
]);

function handleError(res: Response, error: unknown, context: string) {
	if (error instanceof Error && error.message === "INQUIRY-NOT-FOUND") {
		return res.status(404).json({ message: "Consulta no encontrada" });
	}
	if (error instanceof Error && error.message === "SCHEDULED-DATE-MINIMUM_BUSINESS_HOURS") {
		return res.status(400).json({ message: "La fecha debe estar a 48 horas hábiles como mínimo" });
	}
	if (error instanceof Error && error.message === "SCHEDULED-DATE-MAXIMUM_DAYS") {
		return res.status(400).json({ message: "La fecha no puede superar los 30 días" });
	}
	if (error instanceof Error && error.message === "SCHEDULED-DATE-INVALID_DATE") {
		return res.status(400).json({ message: "La fecha programada es inválida" });
	}
	if (error instanceof Error && error.message === "SCHEDULED-DATE-NON_WORKING_DAY") {
		return res.status(400).json({ message: "La fecha cae en un día no laborable" });
	}
	if (error instanceof Error && error.name === "ValidationError") {
		return res.status(400).json({ message: "Datos inválidos" });
	}
	if (error instanceof Error && error.message === "INQUIRY-ATTACHMENT-TOO-LARGE") {
		return res.status(413).json({ message: "El archivo adjunto supera el tamaño permitido" });
	}
	if (error instanceof Error && ATTACHMENT_VALIDATION_ERRORS.has(error.message)) {
		return res.status(400).json({ message: "Archivo adjunto inválido" });
	}
	console.error(`Error en ${context}`, error);
	return res.status(500).json({ message: "Error interno del servidor" });
}

export const inquiryControllers = {
	// Public: answers only what the form needs, not the stored document.
	create: async (req: Request, res: Response) => {
		try {
			const data = matchedData(req, { locations: ["body"] });
			const inquiry = await inquiryUseCases.create({
				name: data.name,
				lastName: data.lastName,
				dni: data.dni,
				address: data.address,
				email: data.email,
				phone: data.phone,
				type: data.type,
				preferredDate: data.preferredDate,
				preferredTime: data.preferredTime,
				availabilityWeekdays: data.availabilityWeekdays,
				availabilityWindows: data.availabilityWindows,
				message: data.message,
				userId: req.user?.id,
				attachments: Array.isArray(req.files)
					? req.files.map((file) => ({
							buffer: file.buffer,
							mimetype: file.mimetype,
							originalname: file.originalname,
							size: file.size,
						}))
					: [],
			});
			return res.status(201).json({
				message: "Recibimos tu consulta. Te vamos a contactar a la brevedad.",
				id: String(inquiry._id),
			});
		} catch (error) {
			if (error instanceof Error && error.message === "INQUIRY-ATTACHMENTS-AUTH-REQUIRED") {
				return res.status(401).json({ message: "Iniciá sesión para adjuntar archivos" });
			}
			return handleError(res, error, "create inquiry");
		}
	},
	list: async (req: Request, res: Response) => {
		try {
			const queryParams = matchedData(req, { locations: ["query"] });
			const result = await inquiryUseCases.list({
				page: queryParams.page ?? 1,
				limit: queryParams.limit ?? 20,
				status: queryParams.status,
				type: queryParams.type,
			});
			return res.status(200).json(result);
		} catch (error) {
			return handleError(res, error, "list inquiries");
		}
	},
	getById: async (req: Request, res: Response) => {
		try {
			return res.status(200).json(await inquiryUseCases.getById(req.params.id as string));
		} catch (error) {
			return handleError(res, error, "get inquiry");
		}
	},
	getAttachment: async (req: Request, res: Response) => {
		try {
			const rawAttachmentIndex = req.params.attachmentIndex;
			if (typeof rawAttachmentIndex !== "string" || !/^(0|[1-9]\d*)$/.test(rawAttachmentIndex)) {
				return res.status(404).json({ message: "Archivo adjunto no encontrado" });
			}
			const attachmentIndex = Number(rawAttachmentIndex);

			const inquiry = await inquiryUseCases.getById(req.params.id as string);
			const isAdmin = ADMIN_ROLES.includes(req.user!.role);
			const isOwner = inquiry.userId && String(inquiry.userId) === req.user!.id;
			if (!isAdmin && !isOwner) {
				return res.status(404).json({ message: "Archivo adjunto no encontrado" });
			}

			const attachment = inquiry.attachments[attachmentIndex];
			if (!attachment) {
				return res.status(404).json({ message: "Archivo adjunto no encontrado" });
			}

			const content = await inquiryAttachmentStorage.fetch(attachment);
			res.setHeader(
				"Content-Disposition",
				`attachment; filename*=UTF-8''${encodeURIComponent(attachment.displayName)}`,
			);
			res.type(attachment.mimeType);
			return res.send(content);
		} catch (error) {
			return handleError(res, error, "get inquiry attachment");
		}
	},
	update: async (req: Request, res: Response) => {
		try {
			const { status, notes, scheduledVisitAt } = matchedData(req, { locations: ["body"] });
			const inquiry = await inquiryUseCases.update(req.params.id as string, {
				status,
				notes,
				scheduledVisitAt,
			});
			return res.status(200).json(inquiry);
		} catch (error) {
			return handleError(res, error, "update inquiry");
		}
	},
};
