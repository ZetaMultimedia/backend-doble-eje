import { NextFunction, Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { PAYMENT_METHOD, PAYMENT_STATUS } from "../models/order.model.js";

const PAYMENT_METHODS = Object.values(PAYMENT_METHOD) as string[];
// Statuses an admin can set; RECEIPT_SENT comes from the receipt upload.
const REVIEW_STATUSES: string[] = [PAYMENT_STATUS.IN_REVIEW, PAYMENT_STATUS.APPROVED, PAYMENT_STATUS.REJECTED];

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
  const paymentMethod = req.body.payment_method;
  if (paymentMethod !== undefined && paymentMethod !== null && paymentMethod !== "") {
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        message: "Datos inválidos",
        errors: [{ field: "payment_method", message: "El método de pago debe ser CASH o DIRECT_WIRE" }],
      });
    }
  } else {
    delete req.body.payment_method;
  }
  next();
}

// PATCH /api/orders/:id/payment. Rejecting needs a reason the customer can read.
function validatePaymentReview(req: Request, res: Response, next: NextFunction) {
  const status = req.body?.status;
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : req.body?.reason;
  const errors: { field: string; message: string }[] = [];
  if (!REVIEW_STATUSES.includes(status)) {
    errors.push({ field: "status", message: "El estado debe ser IN_REVIEW, APPROVED o REJECTED" });
  }
  if (reason !== undefined && reason !== null && reason !== "" && (typeof reason !== "string" || reason.length > 300)) {
    errors.push({ field: "reason", message: "El motivo debe tener hasta 300 caracteres" });
  } else if (status === PAYMENT_STATUS.REJECTED && (typeof reason !== "string" || reason.length < 3)) {
    errors.push({ field: "reason", message: "Indicá el motivo del rechazo" });
  }
  if (errors.length > 0) return res.status(400).json({ message: "Datos inválidos", errors });
  req.body = { status, ...(typeof reason === "string" && reason !== "" && { reason }) };
  next();
}

export { validateOrder, validatePaymentReview };