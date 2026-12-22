import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { couponUseCases } from "../useCases/coupon.useCases.js";

// Errores de negocio del cupón → respuesta HTTP.
const ERRORS: Record<string, { status: number; message: string; field?: string }> = {
	"COUPON-NOT-FOUND": { status: 404, message: "Cupón no encontrado" },
	"COUPON-CODE-TAKEN": { status: 409, message: "Ya existe un cupón con ese código" },
	"COUPON-INVALID-VALUE": { status: 400, message: "El porcentaje debe estar entre 0 y 100 y el monto fijo debe ser mayor a 0", field: "value" },
	"COUPON-INVALID-DATES": { status: 400, message: "La fecha de inicio debe ser anterior al vencimiento", field: "expiration" },
	"COUPON-INACTIVE": { status: 400, message: "El cupón no está activo" },
	"COUPON-NOT-STARTED": { status: 400, message: "El cupón todavía no está vigente" },
	"COUPON-EXPIRED": { status: 400, message: "El cupón está vencido" },
	"COUPON-EXHAUSTED": { status: 400, message: "El cupón alcanzó su límite de usos" },
	"COUPON-MIN-AMOUNT": { status: 400, message: "La compra no alcanza el monto mínimo del cupón" },
	"COUPON-NOT-APPLICABLE": { status: 400, message: "El cupón no aplica a los productos del carrito" },
	"INVALID-PASSWORD": { status: 403, message: "Contraseña incorrecta" },
};

function handleError(res: Response, error: unknown, context: string) {
	const mapped = ERRORS[error instanceof Error ? error.message : ""];
	if (mapped) {
		const body = mapped.field
			? { message: "Datos inválidos", errors: [{ field: mapped.field, message: mapped.message }] }
			: { message: mapped.message };
		return res.status(mapped.status).json(body);
	}
	console.error(`Error en ${context}`, error);
	return res.status(500).json({ message: "Error interno del servidor" });
}

// Convierte las fechas ISO que llegan del panel en Date.
function toInput(data: Record<string, unknown>) {
	const input: Record<string, unknown> = { ...data };
	for (const key of ["startsAt", "expiration"]) {
		if (typeof input[key] === "string") input[key] = new Date(input[key] as string);
	}
	return input;
}

export const couponControllers = {
	list: async (req: Request, res: Response) => {
		try {
			const { page = 1, limit = 10 } = matchedData(req, { locations: ["query"] });
			return res.status(200).json(await couponUseCases.list(page, limit));
		} catch (error) {
			return handleError(res, error, "list coupons");
		}
	},
	getById: async (req: Request, res: Response) => {
		try {
			return res.status(200).json(await couponUseCases.getById(req.params.id as string));
		} catch (error) {
			return handleError(res, error, "get coupon");
		}
	},
	create: async (req: Request, res: Response) => {
		try {
			const data = toInput(matchedData(req, { locations: ["body"] }));
			return res.status(201).json(await couponUseCases.create(data as never));
		} catch (error) {
			return handleError(res, error, "create coupon");
		}
	},
	update: async (req: Request, res: Response) => {
		try {
			const data = toInput(matchedData(req, { locations: ["body"] }));
			return res.status(200).json(await couponUseCases.update(req.params.id as string, data as never));
		} catch (error) {
			return handleError(res, error, "update coupon");
		}
	},
	delete: async (req: Request, res: Response) => {
		try {
			const result = await couponUseCases.delete(req.params.id as string, req.body.password, req.user!.id);
			return res.status(result.deferred ? 202 : 200).json({
				message: result.deferred
					? "Cupón oculto y pendiente de eliminación por mantenimiento"
					: "Cupón eliminado",
			});
		} catch (error) {
			return handleError(res, error, "delete coupon");
		}
	},
	impact: async (req: Request, res: Response) => {
		try {
			return res.status(200).json(await couponUseCases.impact(req.params.id as string));
		} catch (error) {
			return handleError(res, error, "coupon impact");
		}
	},
	validate: async (req: Request, res: Response) => {
		try {
			const { code, items = [], kits = [] } = matchedData(req, { locations: ["body"] });
			const result = await couponUseCases.validate({ code, items, kits, userId: req.user!.id });
			return res.status(200).json(result);
		} catch (error) {
			return handleError(res, error, "validate coupon");
		}
	},
};
