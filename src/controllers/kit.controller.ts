import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { ADMIN_ROLES } from "../middleware/auth.middleware.js";
import { kitUseCases } from "../useCases/kit.useCases.js";

const isAdmin = (req: Request) => Boolean(req.user && ADMIN_ROLES.includes(req.user.role));

function handleError(res: Response, error: unknown, context: string) {
	const code = error instanceof Error ? error.message : "";
	if (code === "KIT-NOT-FOUND") return res.status(404).json({ message: "Kit no encontrado" });
	if (code === "KIT-EMPTY-RULE" || code === "KIT-INVALID-SUBCATEGORY") {
		return res.status(400).json({
			message: "Datos inválidos",
			errors: [
				{
					field: "compatibility",
					message:
						code === "KIT-EMPTY-RULE"
							? "La regla necesita al menos una sub-categoría"
							: "Hay sub-categorías que no existen, están inactivas o no son sub-categorías",
				},
			],
		});
	}
	console.error(`Error en ${context}`, error);
	return res.status(500).json({ message: "Error interno del servidor" });
}

export const kitControllers = {
	validate: async (req: Request, res: Response) => {
		try {
			const result = await kitUseCases.validate(req.body);
			return res.status(result.valid ? 200 : 400).json(result);
		} catch (error) {
			console.error("Error al validar kit", error);
			return res.status(500).json({
				valid: false,
				errors: [{ code: "INTERNAL-ERROR", message: "Error interno al validar el kit" }],
			});
		}
	},
	list: async (req: Request, res: Response) => {
		try {
			const { includeInactive } = matchedData(req, { locations: ["query"] });
			return res.status(200).json(await kitUseCases.list(isAdmin(req) && includeInactive === true));
		} catch (error) {
			return handleError(res, error, "list kits");
		}
	},
	getById: async (req: Request, res: Response) => {
		try {
			return res.status(200).json(await kitUseCases.getById(req.params.id as string, isAdmin(req)));
		} catch (error) {
			return handleError(res, error, "get kit");
		}
	},
	create: async (req: Request, res: Response) => {
		try {
			const { name, compatibility, active } = matchedData(req, { locations: ["body"] });
			return res.status(201).json(await kitUseCases.create({ name, compatibility, active }));
		} catch (error) {
			return handleError(res, error, "create kit");
		}
	},
	update: async (req: Request, res: Response) => {
		try {
			const { name, compatibility, active } = matchedData(req, { locations: ["body"] });
			return res
				.status(200)
				.json(await kitUseCases.update(req.params.id as string, { name, compatibility, active }));
		} catch (error) {
			return handleError(res, error, "update kit");
		}
	},
	deactivate: async (req: Request, res: Response) => {
		try {
			await kitUseCases.deactivate(req.params.id as string);
			return res.status(200).json({ message: "Kit desactivado" });
		} catch (error) {
			return handleError(res, error, "deactivate kit");
		}
	},
};
