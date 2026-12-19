import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { inquiryUseCases } from "../useCases/inquiry.useCases.js";

function handleError(res: Response, error: unknown, context: string) {
	if (error instanceof Error && error.message === "INQUIRY-NOT-FOUND") {
		return res.status(404).json({ message: "Consulta no encontrada" });
	}
	if (error instanceof Error && error.name === "ValidationError") {
		return res.status(400).json({ message: "Datos inválidos" });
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
				email: data.email,
				phone: data.phone,
				type: data.type,
				preferredDate: data.preferredDate,
				preferredTime: data.preferredTime,
				message: data.message,
			});
			return res.status(201).json({
				message: "Recibimos tu consulta. Te vamos a contactar a la brevedad.",
				id: String(inquiry._id),
			});
		} catch (error) {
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
