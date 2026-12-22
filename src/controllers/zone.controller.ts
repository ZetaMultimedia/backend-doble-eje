import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { ADMIN_ROLES } from "../middleware/auth.middleware.js";
import { zoneUseCases } from "../useCases/zone.useCases.js";

const isAdmin = (req: Request) => Boolean(req.user && ADMIN_ROLES.includes(req.user.role));

function handleError(res: Response, error: unknown, context: string) {
	const code = error instanceof Error ? error.message : "";
	if (code === "ZONE-NOT-FOUND") return res.status(404).json({ message: "Zona no encontrada" });
	if (code === "ZONE-NAME-TAKEN") {
		return res.status(409).json({ message: "Ya existe una zona con ese nombre" });
	}
	if (code === "ZONE-INVALID-AREA") {
		return res.status(400).json({
			message: "Datos inválidos",
			errors: [{ field: "area", message: "La zona no es válida: revisá que sus bordes no se crucen" }],
		});
	}
	if (code === "INVALID-PASSWORD") return res.status(403).json({ message: "Contraseña incorrecta" });
	console.error(`Error en ${context}`, error);
	return res.status(500).json({ message: "Error interno del servidor" });
}

// The public list hides what only the panel needs.
function publicZone(zone: Awaited<ReturnType<typeof zoneUseCases.getById>>) {
	return {
		_id: zone._id,
		name: zone.name,
		description: zone.description,
		area: zone.area,
		deliveryDays: zone.deliveryDays,
		color: zone.color,
	};
}

export const zoneControllers = {
	list: async (req: Request, res: Response) => {
		try {
			const { includeInactive } = matchedData(req, { locations: ["query"] });
			const admin = isAdmin(req);
			const zones = await zoneUseCases.list(admin && includeInactive === true);
			return res.status(200).json(admin ? zones : zones.map(publicZone));
		} catch (error) {
			return handleError(res, error, "list zones");
		}
	},
	lookup: async (req: Request, res: Response) => {
		try {
			const { lat, lng } = matchedData(req, { locations: ["query"] });
			const zone = await zoneUseCases.findForPoint(lng, lat);
			return res.status(200).json({ zone: zone ? publicZone(zone) : null });
		} catch (error) {
			return handleError(res, error, "lookup zone");
		}
	},
	getById: async (req: Request, res: Response) => {
		try {
			return res.status(200).json(await zoneUseCases.getById(req.params.id as string));
		} catch (error) {
			return handleError(res, error, "get zone");
		}
	},
	create: async (req: Request, res: Response) => {
		try {
			const data = matchedData(req, { locations: ["body"] });
			const zone = await zoneUseCases.create({
				name: data.name,
				description: data.description,
				area: data.area,
				deliveryDays: data.deliveryDays,
				color: data.color,
				active: data.active,
			});
			return res.status(201).json(zone);
		} catch (error) {
			return handleError(res, error, "create zone");
		}
	},
	update: async (req: Request, res: Response) => {
		try {
			const data = matchedData(req, { locations: ["body"] });
			const zone = await zoneUseCases.update(req.params.id as string, {
				name: data.name,
				description: data.description,
				area: data.area,
				deliveryDays: data.deliveryDays,
				color: data.color,
				active: data.active,
			});
			return res.status(200).json(zone);
		} catch (error) {
			return handleError(res, error, "update zone");
		}
	},
	delete: async (req: Request, res: Response) => {
		try {
			const result = await zoneUseCases.delete(req.params.id as string, req.body.password, req.user!.id);
			return res.status(result.deferred ? 202 : 200).json({
				message: result.deferred
					? "Zona oculta y pendiente de eliminación por mantenimiento"
					: "Zona eliminada",
			});
		} catch (error) {
			return handleError(res, error, "delete zone");
		}
	},
};
