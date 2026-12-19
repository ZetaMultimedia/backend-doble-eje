import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { MetricsFilters, metricsUseCases } from "../useCases/metrics.useCases.js";

const handle =
	(context: keyof typeof metricsUseCases) => async (req: Request, res: Response) => {
		try {
			const filters = matchedData<MetricsFilters>(req, { locations: ["query"] });
			return res.status(200).json(await metricsUseCases[context](filters));
		} catch (error) {
			if (error instanceof Error && error.message === "ZONE-NOT-FOUND") {
				return res.status(404).json({ message: "Zona no encontrada" });
			}
			console.error(`Error en metrics ${context}`, error);
			return res.status(500).json({ message: "Error interno del servidor" });
		}
	};

export const metricsControllers = {
	summary: handle("summary"),
	zones: handle("zones"),
	activity: handle("activity"),
	customers: handle("customers"),
	products: handle("products"),
};