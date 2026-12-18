import { NextFunction, Request, Response } from "express";
import { isValidObjectId } from "mongoose";

function validateOrder(req: Request, res: Response, next: NextFunction) {
  const items = req.body.items;
  const kits = req.body.kits;
  if ((!Array.isArray(items) || items.length === 0) && (!Array.isArray(kits) || kits.length === 0)) {
    return res.status(400).json({ message: "La orden debe tener productos o kits" });
  }

  const invalidItem = Array.isArray(items) && items.some(
    (item) =>
      !item ||
      !isValidObjectId(item.product_id) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1,
  );
  if (invalidItem) {
    return res.status(400).json({ message: "Producto o cantidad inválidos" });
  }
  const invalidKit = Array.isArray(kits) && kits.some((kit) =>
    !kit ||
    !Array.isArray(kit.components) ||
    kit.components.length === 0 ||
    !Number.isInteger(kit.quantity ?? 1) ||
    (kit.quantity ?? 1) < 1 ||
    kit.components.some((component: { product_id?: string; quantity?: number }) =>
      !isValidObjectId(component?.product_id) ||
      !Number.isInteger(component.quantity) ||
      (component.quantity ?? 0) < 1,
    )
  );
  if (invalidKit) {
    return res.status(400).json({ valid: false, message: "Kit o componentes inválidos" });
  }
  const coupon = req.body.coupon;
  if (coupon !== undefined && coupon !== null && coupon !== "") {
    if (typeof coupon !== "string" || coupon.trim().length === 0 || coupon.trim().length > 40) {
      return res.status(400).json({
        message: "Datos inválidos",
        errors: [{ field: "coupon", message: "Código de cupón inválido" }],
      });
    }
    req.body.coupon = coupon.trim();
  } else {
    delete req.body.coupon;
  }
  next();
}

export { validateOrder };