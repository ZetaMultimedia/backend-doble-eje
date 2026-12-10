import { NextFunction, Request, Response } from "express";
import { body, param, query } from "express-validator";
import { verifyToken } from "./jwt.js";

const NAME_MIN = 2;
const NAME_MAX = 50;
const DESCRIPTION_MAX = 255;
const ALLOWED_FIELDS = ["name", "description", "isActive"];


function optionalAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.headers.authorization) return next();
  return verifyToken(req, res, next);
}

const categoryIdValidator = param("id")
  .isMongoId()
  .withMessage("El id de la categoría no es válido");

const nameValidator = (required: boolean) => {
  const chain = body("name");
  if (!required) chain.optional();
  return chain
    .isString()
    .withMessage("El campo name debe ser texto")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("El campo name es obligatorio")
    .bail()
    .isLength({ min: NAME_MIN, max: NAME_MAX })
    .withMessage(
      `El campo name debe tener entre ${NAME_MIN} y ${NAME_MAX} caracteres`,
    );
};

const descriptionValidator = body("description")
  .optional()
  .isString()
  .withMessage("El campo description debe ser texto")
  .bail()
  .trim()
  .isLength({ max: DESCRIPTION_MAX })
  .withMessage(
    `El campo description debe tener como máximo ${DESCRIPTION_MAX} caracteres`,
  );

const isActiveValidator = body("isActive")
  .optional()
  .isBoolean({ strict: true })
  .withMessage("El campo isActive debe ser true o false");

const listCategoriesValidator = [
  query("includeInactive")
    .optional()
    .isBoolean()
    .withMessage("El parámetro includeInactive debe ser true o false"),
];

const createCategoryValidator = [
  nameValidator(true),
  descriptionValidator,
  isActiveValidator,
];

const updateCategoryValidator = [
  categoryIdValidator,
  nameValidator(false),
  descriptionValidator,
  isActiveValidator,
  body().custom((value) => {
    const hasSomeField =
      value &&
      typeof value === "object" &&
      ALLOWED_FIELDS.some((field) => field in value);
    if (!hasSomeField) {
      throw new Error(
        "Enviá al menos uno de estos campos: name, description, isActive",
      );
    }
    return true;
  }),
];

export {
  categoryIdValidator,
  createCategoryValidator,
  listCategoriesValidator,
  optionalAuth,
  updateCategoryValidator,
};
