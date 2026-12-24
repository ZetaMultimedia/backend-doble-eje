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
	if (code === "INVALID-PASSWORD") {
		return res.status(403).json({ message: "Contraseña incorrecta" });
	}
	if (code === "PRODUCT-MUST-BE-INACTIVE") {
		return res.status(409).json({ message: "Solo se pueden eliminar definitivamente productos de la papelera" });
	}
	if (code === "SUBCATEGORY-INVALID") {
		return res.status(400).json({
			message: "Datos inválidos",
			errors: [
				{
					field: "subcategory_id",
					message: "La sub-categoría no existe, está inactiva o no pertenece a la categoría",
				},
			],
		});
	}
	if (code === "KIT-NOT-FOUND") {
		return res.status(404).json({ message: "Kit no encontrado" });
	}
	if (code === "CATEGORY-NOT-FOUND") {
		return res
			.status(400)
			.json({ message: "La categoría no existe o está inactiva" });
	}
	if (code === "PRODUCT-IMAGE-LIMIT-REACHED") {
		return res.status(409).json({ message: "El producto alcanzó el máximo de imágenes" });
	}
	if (code === "PRODUCT-IMAGE-NOT-FOUND") {
		return res.status(404).json({ message: "Imagen de producto no encontrada" });
	}
	if (code === "PRODUCT-IMAGE-STORAGE-UNAVAILABLE") {
		return res.status(503).json({ message: "El almacenamiento de imágenes no está disponible" });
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
	uploadImage: async (req: Request, res: Response) => {
		try {
			if (!req.file) return res.status(400).json({ message: "Enviá una imagen" });
			const product = await productUseCases.uploadImage(req.params.id as string, req.file.buffer);
			return res.status(201).json(product);
		} catch (error) {
			return handleError(res, error, "upload product image");
		}
	},
	removeImage: async (req: Request, res: Response) => {
		try {
			const product = await productUseCases.removeImage(
				req.params.id as string,
				decodeURIComponent(req.params.public_id as string),
			);
			return res.status(200).json(product);
		} catch (error) {
			return handleError(res, error, "remove product image");
		}
	},
	list: async (req: Request, res: Response) => {
		try {
			const queryParams = matchedData(req, { locations: ["query"] });
			const result = await productUseCases.list({
				page: queryParams.page ?? 1,
				limit: queryParams.limit ?? 12,
				category: queryParams.category,
				search: queryParams.search || undefined,
				sort: queryParams.sort,
				subcategory: queryParams.subcategory,
				includeInactive: wantsInactive(req, queryParams.includeInactive),
				inactiveOnly: wantsInactive(req, queryParams.inactiveOnly),
			});
			return res.status(200).json(result);
		} catch (error) {
			return handleError(res, error, "list products");
		}
	},
	topSelling: async (req: Request, res: Response) => {
		try {
			const { limit = 10 } = matchedData(req, { locations: ["query"] });
			return res.status(200).json(await productUseCases.topSelling({ limit }));
		} catch (error) {
			return handleError(res, error, "list top-selling products");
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
	compatible: async (req: Request, res: Response) => {
		try {
			const queryParams = matchedData(req, { locations: ["query"] });
			const result = await productUseCases.compatible(req.params.id as string, {
				page: queryParams.page ?? 1,
				limit: queryParams.limit ?? 20,
				kitId: queryParams.kit_id,
			});
			return res.status(200).json(result);
		} catch (error) {
			return handleError(res, error, "list compatible products");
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
	duplicate: async (req: Request, res: Response) => {
		try {
			const product = await productUseCases.duplicate(req.params.id as string, req.user!.id);
			return res.status(201).json(product);
		} catch (error) {
			return handleError(res, error, "duplicate product");
		}
	},
	remove: async (req: Request, res: Response) => {
		try {
			await productUseCases.remove(req.params.id as string, req.user!.id);
			return res.status(204).send();
		} catch (error) {
			return handleError(res, error, "delete product");
		}
	},
	permanentDelete: async (req: Request, res: Response) => {
		try {
			const result = await productUseCases.permanentDelete(req.params.id as string, req.body.password, req.user!.id);
			return result.deferred
				? res.status(202).json({ message: "Producto oculto y pendiente de eliminación por mantenimiento" })
				: res.status(204).send();
		} catch (error) {
			return handleError(res, error, "permanently delete product");
		}
	},
};
