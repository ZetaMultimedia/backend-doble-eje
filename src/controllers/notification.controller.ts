import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { notificationUseCases } from "../useCases/notification.useCases.js";

function errorCode(error: unknown) {
	return error instanceof Error ? error.message : undefined;
}

function sendError(res: Response, error: unknown) {
	switch (errorCode(error)) {
		case "NOTIFICATION-ID-INVALID":
			return res.status(400).json({ message: "Notificación inválida" });
		case "NOTIFICATION-NOT-FOUND":
			return res.status(404).json({ message: "Notificación no encontrada" });
		default:
			console.error("Error en notificaciones", error);
			return res.status(500).json({ message: "Error interno del servidor" });
	}
}

export const notificationControllers = {
	listMine: async (req: Request, res: Response) => {
		try {
			const { page = 1, limit = 20 } = matchedData(req, { locations: ["query"] });
			const result = await notificationUseCases.listMine(req.user!.id, page, limit);
			return res.status(200).json({
				...result,
				page,
				limit,
				totalPages: Math.ceil(result.total / limit),
			});
		} catch (error) {
			return sendError(res, error);
		}
	},

	markRead: async (req: Request, res: Response) => {
		try {
			const { id } = matchedData(req, { locations: ["params"] });
			const notification = await notificationUseCases.markRead(req.user!.id, id);
			return res.status(200).json({ notification });
		} catch (error) {
			return sendError(res, error);
		}
	},

	markAllRead: async (req: Request, res: Response) => {
		try {
			const result = await notificationUseCases.markAllRead(req.user!.id);
			return res.status(200).json(result);
		} catch (error) {
			return sendError(res, error);
		}
	},
};
