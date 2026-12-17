import { Request, Response } from "express";
import { orderUseCases } from "../useCases/order.useCases.js";

const ERRORS: Record<string, [number, string]> = {
	"PRODUCT-NOT-AVAILABLE": [400, "Producto no disponible"],
	"INSUFFICIENT-STOCK": [400, "Stock insuficiente"],
	"MIXED-CURRENCIES": [400, "Todos los productos deben tener la misma moneda"],
	"KIT-VALIDATION": [400, "El kit no cumple las reglas de compatibilidad"],
	"ORDER-NOT-FOUND": [404, "Orden no encontrada"],
	"INVALID-TRANSITION": [409, "El pedido no puede pasar a ese estado"],
	"CUSTOMER-NOT-FOUND": [400, "No hay un cliente con ese email"],
};

function sendError(res: Response, error: unknown) {
	const known = error instanceof Error ? ERRORS[error.message] : undefined;
	const [status, message] = known ?? [500, "Error interno"];
	return res.status(status).json({ message });
}
export const orderControllers = {
		createManual: async (req: Request, res: Response) => {
		try {
			const { items, customer_email, customer_name } = req.body;
			const order = await orderUseCases.createManual(req.user!.id, items, {
				email: customer_email,
				name: customer_name,
			});
			res.status(201).json(order);
		} catch (error) {
			sendError(res, error);
		}
	},
		updateStatus: async (req: Request, res: Response) => {
		try {
			const order = await orderUseCases.updateStatus(
				req.params.id as string,
				req.body?.status,
				req.user!.id,
			);
			res.status(200).json(order);
		} catch (error) {
			sendError(res, error);
		}
	},
	create: async (req: Request, res: Response) => {
		try {
			const order = await orderUseCases.create(req.user!.id, req.body.items ?? [], req.body.kits);
			res.status(201).json(order);
		} catch (error) {
			if (error instanceof Error && error.message === "PRODUCT-NOT-AVAILABLE") {
				return res.status(400).json({ message: "Producto no disponible" });
			}
			if (error instanceof Error && error.message === "INSUFFICIENT-STOCK") {
				return res.status(400).json({ message: "Stock insuficiente" });
			}
			if (error instanceof Error && error.message === "MIXED-CURRENCIES") {
				return res.status(400).json({
					message: "Todos los productos deben tener la misma moneda",
				});
			}
			if (error instanceof Error && error.message === "KIT-VALIDATION") {
				return res.status(400).json({
					valid: false,
					message: "El kit no cumple las reglas de compatibilidad",
					errors: [{ code: "KIT-VALIDATION", message: "Validá los componentes y las subcategorías requeridas" }],
				});
			}
			return res.status(500).json({ message: error });
		}
	},
	listMine: async (req: Request, res: Response) => {
		try {
			const orders = await orderUseCases.listMine(req.user!.id);
			res.status(200).json(orders);
		} catch (error) {
			return res.status(500).json({ message: error });
		}
	},
	list: async (_req: Request, res: Response) => {
		try {
			const orders = await orderUseCases.list();
			res.status(200).json(orders);
		} catch (error) {
			return res.status(500).json({ message: error });
		}
	},
	getById: async (req: Request, res: Response) => {
		try {
			const order = await orderUseCases.getById(
				req.params.id as string,
				req.user!.id,
				req.user!.role,
			);
			res.status(200).json(order);
		} catch (error) {
			if (error instanceof Error && error.message === "ORDER-NOT-FOUND") {
				return res.status(404).json({ message: "Orden no encontrada" });
			}
			if (error instanceof Error && error.message === "ORDER-FORBIDDEN") {
				return res.status(403).json({ message: "No podés ver esta orden" });
			}
			return res.status(500).json({ message: error });
		}
	},
};
