import { Request, Response } from "express";
import { matchedData } from "express-validator";
import { ADMIN_ROLES } from "../middleware/auth.middleware.js";
import { productUseCases } from "../useCases/product.useCases.js";

// Inactive products are only visible to Admin and Master Admin, and only
// when they ask for them.
function wantsInactive(req: Request, includeInactive: unknown) {
	return Boolean(
		includeInactive === true && req.user && ADMIN_ROLES.includes(req.user.role),
	);
}

function errorCode(error: unknown) {
	return error instanceof Error ? error.message : undefined;
}

function handleError(res: Response, error: unknown, context: string) {
	const code = errorCode(error);
	if (code === "PRODUCT-NOT-FOUND") {
		return res.status(404).json({ message: "Producto no encontrado" });
	}
	if (code === "CATEGORY-NOT-FOUND") {
		return res
			.status(400)
			.json({ message: "La categoría no existe o está inactiva" });
	}
	if (error instanceof Error && error.name === "ValidationError") {
		return res
			.status(400)
			.json({ message: "Datos inválidos", detail: error.message });
	}
	console.error(`Error en ${context}`, error);
	return res.status(500).json({ message: "Error interno del servidor" });
}

export const productControllers = {
	list: async (req: Request, res: Response) => {
		try {
			const queryParams = matchedData(req, { locations: ["query"] });
			const result = await productUseCases.list({
				page: queryParams.page ?? 1,
				limit: queryParams.limit ?? 12,
				category: queryParams.category,
				search: queryParams.search || undefined,
				sort: queryParams.sort,
				includeInactive: wantsInactive(req, queryParams.includeInactive),
			});
			return res.status(200).json(result);
		} catch (error) {
			return handleError(res, error, "list products");
		}
	},
	getById: async (req: Request, res: Response) => {
		try {
			const { includeInactive } = matchedData(req, { locations: ["query"] });
			const product = await productUseCases.getById(
				req.params.id as string,
				wantsInactive(req, includeInactive),
			);
			return res.status(200).json(product);
		} catch (error) {
			return handleError(res, error, "get product");
		}
	},
	create: async (req: Request, res: Response) => {
		try {
			const product = await productUseCases.create(req.body, req.user!.id);
			return res.status(201).json(product);
		} catch (error) {
			return handleError(res, error, "create product");
		}
	},
	update: async (req: Request, res: Response) => {
		try {
			const product = await productUseCases.update(
				req.params.id as string,
				req.body,
			);
			return res.status(200).json(product);
		} catch (error) {
			return handleError(res, error, "update product");
		}
	},
	remove: async (req: Request, res: Response) => {
		try {
			await productUseCases.remove(req.params.id as string);
			return res.status(204).send();
		} catch (error) {
			return handleError(res, error, "delete product");
		}
	},
};
