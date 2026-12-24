import { Request, Response } from "express";
import { orderUseCases } from "../useCases/order.useCases.js";

const ERRORS: Record<string, [number, string]> = {
	"PRODUCT-NOT-AVAILABLE": [400, "Producto no disponible"],
	"INSUFFICIENT-STOCK": [400, "Stock insuficiente"],
	"MIXED-CURRENCIES": [400, "Todos los productos deben tener la misma moneda"],
	"KIT-VALIDATION": [400, "El kit no cumple las reglas de compatibilidad"],
	"ORDER-NOT-FOUND": [404, "Orden no encontrada"],
	"ORDER-FORBIDDEN": [403, "No podés ver esta orden"],
	"CANNOT-CANCEL-ORDER": [409, "Este pedido ya no se puede cancelar"],
	"INVALID-TRANSITION": [409, "El pedido no puede pasar a ese estado"],
	"SCHEDULED-DATE-MINIMUM_BUSINESS_HOURS": [400, "La fecha debe estar a 48 horas hábiles como mínimo"],
	"SCHEDULED-DATE-MAXIMUM_DAYS": [400, "La fecha no puede superar los 30 días"],
	"SCHEDULED-DATE-INVALID_DATE": [400, "La fecha programada es inválida"],
	"SCHEDULED-DATE-NON_WORKING_DAY": [400, "La fecha cae en un día no laborable"],
	// 52 - endpoint/payment. Also what the second of two simultaneous reviews gets.
	"INVALID-PAYMENT-TRANSITION": [409, "El pago no puede pasar a ese estado"],
	"CUSTOMER-NOT-FOUND": [400, "No hay un cliente con ese email"],
	// 45 - endpoint/coupons. An unknown code (or one of another customer) is
	// a 400 here: the order is the request that failed, not the coupon.
	"COUPON-NOT-FOUND": [400, "El cupón no existe"],
	"COUPON-INACTIVE": [400, "El cupón no está activo"],
	"COUPON-NOT-STARTED": [400, "El cupón todavía no está vigente"],
	"COUPON-EXPIRED": [400, "El cupón está vencido"],
	"COUPON-EXHAUSTED": [400, "El cupón alcanzó su límite de usos"],
	"COUPON-MIN-AMOUNT": [400, "La compra no alcanza el monto mínimo del cupón"],
	"COUPON-NOT-APPLICABLE": [400, "El cupón no aplica a los productos del carrito"],
};

function sendError(res: Response, error: unknown) {
	const code = error instanceof Error ? error.message : "";
	const known = ERRORS[code];
	if (!known) {
		console.error("Error en órdenes", error);
		return res.status(500).json({ message: "Error interno" });
	}
	const [status, message] = known;
	if (code.startsWith("COUPON-")) {
		return res.status(status).json({ message, errors: [{ field: "coupon", message }] });
	}
	return res.status(status).json({ message });
}
export const orderControllers = {
		createManual: async (req: Request, res: Response) => {
		try {
			const { items, customer_email, customer_name, payment_method } = req.body;
			const order = await orderUseCases.createManual(
				req.user!.id,
				items,
				{ email: customer_email, name: customer_name },
				payment_method,
			);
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
					req.body,
			);
			res.status(200).json(order);
		} catch (error) {
			sendError(res, error);
		}
	},
	updateDelivery: async (req: Request, res: Response) => {
		try {
			const order = await orderUseCases.updateDelivery(req.params.id as string, req.body ?? {});
			res.status(200).json(order);
		} catch (error) {
			sendError(res, error);
		}
	},
	cancel: async (req: Request, res: Response) => {
		try {
			const order = await orderUseCases.cancelByCustomer(req.params.id as string, req.user!.id);
			res.status(200).json(order);
		} catch (error) {
			sendError(res, error);
		}
	},
	reviewPayment: async (req: Request, res: Response) => {
		try {
			const order = await orderUseCases.reviewPayment(
				req.params.id as string,
				req.body.status,
				req.user!.id,
				req.body.reason,
			);
			res.status(200).json(order);
		} catch (error) {
			sendError(res, error);
		}
	},
	create: async (req: Request, res: Response) => {
		try {
			const order = await orderUseCases.create(req.user!.id, req.body.items ?? [], req.body.kits ?? [], {
				coupon: req.body.coupon,
				payment_method: req.body.payment_method,
				delivery_address: req.body.delivery_address,
			});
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
			return sendError(res, error);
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
	tracking: async (req: Request, res: Response) => {
		try {
			const tracking = await orderUseCases.getTracking(
				req.params.id as string,
				req.user!.id,
				req.user!.role,
			);
			return res.status(200).json(tracking);
		} catch (error) {
			if (error instanceof Error && error.message === "ORDER-NOT-FOUND") {
				return res.status(404).json({ message: "Orden no encontrada" });
			}
			if (error instanceof Error && error.message === "ORDER-FORBIDDEN") {
				return res.status(403).json({ message: "No podés ver esta orden" });
			}
			return res.status(500).json({ message: "Error interno" });
		}
	},
};
