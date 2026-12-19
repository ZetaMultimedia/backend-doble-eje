import { NextFunction, Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } from "../models/order.model.js";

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
  if (req.body.delivery_address !== undefined) {
    if (typeof req.body.delivery_address !== "string" || req.body.delivery_address.trim().length === 0 || req.body.delivery_address.trim().length > 500) {
      return res.status(400).json({ message: "Datos inválidos", errors: [{ field: "delivery_address", message: "Dirección inválida" }] });
    }
    req.body.delivery_address = req.body.delivery_address.trim();
  }
  delete req.body.delivery_zone_id;
  delete req.body.delivery_zone_name;
  delete req.body.scheduled_delivery_date;
  delete req.body.scheduled_delivery_day;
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

const STATUS_ALIASES: Record<string, ORDER_STATUS> = {
	PENDING_PAYMENT: ORDER_STATUS.PENDING_PAYMENT,
	PAYMENT_CONFIRMED: ORDER_STATUS.PAYMENT_CONFIRMED,
	PREPARING: ORDER_STATUS.PREPARING,
	IN_PREPARATION: ORDER_STATUS.PREPARING,
	SCHEDULED: ORDER_STATUS.SCHEDULED,
	DELIVERY_SCHEDULED: ORDER_STATUS.SCHEDULED,
	IN_DISTRIBUTION: ORDER_STATUS.IN_DISTRIBUTION,
	OUT_FOR_DELIVERY: ORDER_STATUS.IN_DISTRIBUTION,
	DELIVERED: ORDER_STATUS.DELIVERED,
	CANCELLED: ORDER_STATUS.CANCELLED,
	PENDING: ORDER_STATUS.PENDING,
	PAID: ORDER_STATUS.PAID,
};

function validateOrderStatus(req: Request, res: Response, next: NextFunction) {
	const rawStatus = req.body?.status;
	const status = typeof rawStatus === "string" ? STATUS_ALIASES[rawStatus] : undefined;
	if (!status) {
		return res.status(400).json({
			message: "Datos inválidos",
			errors: [{ field: "status", message: "Estado de seguimiento inválido" }],
		});
	}
	const changes: { status: ORDER_STATUS; delivery_address?: string; delivery_zone_id?: string; delivery_zone_name?: string; scheduled_delivery_date?: Date; scheduled_delivery_day?: number } = { status };

	if (req.body.delivery_address !== undefined) {
		if (typeof req.body.delivery_address !== "string" || req.body.delivery_address.trim().length === 0 || req.body.delivery_address.trim().length > 500) {
			return res.status(400).json({ message: "Datos inválidos", errors: [{ field: "delivery_address", message: "Dirección inválida" }] });
		}
		changes.delivery_address = req.body.delivery_address.trim();
	}
	if (req.body.delivery_zone_id !== undefined) {
		if (!isValidObjectId(req.body.delivery_zone_id)) {
			return res.status(400).json({ message: "Datos inválidos", errors: [{ field: "delivery_zone_id", message: "Zona inválida" }] });
		}
		changes.delivery_zone_id = String(req.body.delivery_zone_id);
	}
	if (req.body.delivery_zone_name !== undefined) {
		if (typeof req.body.delivery_zone_name !== "string" || req.body.delivery_zone_name.trim().length === 0 || req.body.delivery_zone_name.trim().length > 60) {
			return res.status(400).json({ message: "Datos inválidos", errors: [{ field: "delivery_zone_name", message: "Nombre de zona inválido" }] });
		}
		changes.delivery_zone_name = req.body.delivery_zone_name.trim();
	}
	if (req.body.scheduled_delivery_date !== undefined) {
		const date = new Date(req.body.scheduled_delivery_date);
		if (Number.isNaN(date.getTime())) {
			return res.status(400).json({ message: "Datos inválidos", errors: [{ field: "scheduled_delivery_date", message: "Fecha de entrega inválida" }] });
		}
		changes.scheduled_delivery_date = date;
	}
	if (req.body.scheduled_delivery_day !== undefined) {
		const day = Number(req.body.scheduled_delivery_day);
		if (!Number.isInteger(day) || day < 0 || day > 6) {
			return res.status(400).json({ message: "Datos inválidos", errors: [{ field: "scheduled_delivery_day", message: "Día de entrega inválido" }] });
		}
		changes.scheduled_delivery_day = day;
	}
	req.body = changes;
	next();
}

export { validateOrder, validateOrderStatus, validatePaymentReview };