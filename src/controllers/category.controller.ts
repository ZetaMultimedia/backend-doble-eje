import { Request, Response } from "express";
import { ADMIN_ROLES } from "../middleware/auth.middleware.js";
import { categoryUseCases } from "../useCases/category.useCases.js";
import { sendError, sendSuccess } from "../utils/apiResponse.js";

const isAdmin = (req: Request) => Boolean(req.user && ADMIN_ROLES.includes(req.user.role));

function pickCategoryFields(body: Record<string, unknown>) {
  const fields: Record<string, unknown> = {};
  for (const key of ["name", "description", "isActive", "parent_id", "subcategories"]) {
    if (body[key] !== undefined) fields[key] = body[key];
  }
  return fields;
}

function handleKnownError(error: unknown, res: Response) {
  if (!(error instanceof Error)) return false;
  switch (error.message) {
    case "CATEGORY-NOT-FOUND":
      sendError(res, 404, "Categoría no encontrada");
      return true;
    case "CATEGORY-ALREADY-EXISTS":
      sendError(res, 409, "Ya existe una categoría con ese nombre");
      return true;
    case "CATEGORY-HAS-PRODUCTS":
      sendError(
        res,
        409,
        "No se puede eliminar una categoría que tiene productos asociados. Desactivala con isActive: false",
      );
      return true;
    case "INVALID-PASSWORD":
      sendError(res, 403, "Contraseña incorrecta");
      return true;
    default:
      return false;
  }
}

function handleUnexpectedError(error: unknown, res: Response, message: string) {
  console.error(error);
  return sendError(res, 500, message);
}

const categoryControllers = {
  list: async (req: Request, res: Response) => {
    try {
      const includeInactive = isAdmin(req) && req.query.includeInactive === "true";
      const categories = await categoryUseCases.list(includeInactive);
      return sendSuccess(res, 200, "Categorías obtenidas con éxito", categories);
    } catch (error) {
      return handleUnexpectedError(error, res, "Error al obtener las categorías");
    }
  },
  getById: async (req: Request, res: Response) => {
    try {
      const category = await categoryUseCases.getById(
        req.params.id as string,
        isAdmin(req),
      );
      return sendSuccess(res, 200, "Categoría obtenida con éxito", category);
    } catch (error) {
      if (handleKnownError(error, res)) return;
      return handleUnexpectedError(error, res, "Error al obtener la categoría");
    }
  },
  create: async (req: Request, res: Response) => {
    try {
      const category = await categoryUseCases.create(
        pickCategoryFields(req.body) as { name: string },
      );
      return sendSuccess(res, 201, "Categoría creada con éxito", category);
    } catch (error) {
      if (handleKnownError(error, res)) return;
      return handleUnexpectedError(error, res, "Categoría no creada");
    }
  },
  update: async (req: Request, res: Response) => {
    try {
      const category = await categoryUseCases.update(
        req.params.id as string,
        pickCategoryFields(req.body),
      );
      return sendSuccess(res, 200, "Categoría actualizada con éxito", category);
    } catch (error) {
      if (handleKnownError(error, res)) return;
      return handleUnexpectedError(error, res, "Categoría no actualizada");
    }
  },
  delete: async (req: Request, res: Response) => {
    try {
      const result = await categoryUseCases.deleteById(
        req.params.id as string,
        req.body.password,
        req.user!.id,
      );
      return sendSuccess(
        res,
        result.deferred ? 202 : 200,
        result.deferred
          ? "Categoría oculta y pendiente de eliminación por mantenimiento"
          : "Categoría eliminada correctamente",
      );
    } catch (error) {
      if (handleKnownError(error, res)) return;
      return handleUnexpectedError(error, res, "Categoría no eliminada");
    }
  },
};

export { categoryControllers };
