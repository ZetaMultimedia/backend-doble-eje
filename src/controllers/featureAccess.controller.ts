import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { featureAccessServices } from "../services/featureAccess.service.js";
import type { PermissionMap } from "../services/featureAccess.service.js";
import { FEATURE_AVAILABILITY } from "../models/featureAccess.model.js";

function errorCode(error: unknown) {
	return error instanceof Error ? error.message : undefined;
}

function sendError(res: Response, error: unknown) {
	switch (errorCode(error)) {
		case "FEATURE-PERMISSION-INVALID":
			return res.status(400).json({ message: "Configuración de función inválida" });
		case "FEATURE-PERMISSION-LOCKOUT":
			return res.status(409).json({
				message: "No podés quitar el acceso de gestión al Master Admin",
			});
		default:
			console.error("Error en configuración de funciones", error);
			return res.status(500).json({ message: "Error interno del servidor" });
	}
}

export const featureAccessControllers = {
	list: async (_req: Request, res: Response) => {
		try {
			const features = await featureAccessServices.listDefinitions();
			return res.status(200).json({ features });
		} catch (error) {
			return sendError(res, error);
		}
	},

	update: async (req: Request, res: Response) => {
		try {
			const { featureKey } = matchedData(req, { locations: ["params"] });
			const validated = matchedData(req, { locations: ["body"] }) as {
				availability: FEATURE_AVAILABILITY;
				permissions: PermissionMap;
			};
			const changes = {
				availability: validated.availability,
				permissions: validated.permissions,
			};
			const feature = await featureAccessServices.update(featureKey, changes);
			return res.status(200).json({ feature });
		} catch (error) {
			return sendError(res, error);
		}
	},
};
