import { Router } from "express";
import { ADMIN_ROLES, OPERATIONAL_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { validateOrder, validateOrderStatus, validatePaymentReview } from "../middleware/order.middleware.js";
import { orderControllers } from "../controllers/oder.controller.js";

const orderRouter = Router();

orderRouter.use(requireAuth);
orderRouter.post("/", validateOrder, orderControllers.create);
orderRouter.post("/manual", requireRoles(...ADMIN_ROLES), validateOrder, orderControllers.createManual);
orderRouter.patch("/:id/status", requireRoles(...ADMIN_ROLES), validateOrderStatus, orderControllers.updateStatus);
orderRouter.patch("/:id/delivery", requireRoles(...OPERATIONAL_ROLES), orderControllers.updateDelivery);
orderRouter.patch("/:id/payment", requireRoles(...ADMIN_ROLES), validatePaymentReview, orderControllers.reviewPayment);
orderRouter.post("/:id/cancel", orderControllers.cancel);
orderRouter.get("/me", orderControllers.listMine);
orderRouter.get(
  "/",
  requireRoles(...OPERATIONAL_ROLES),
  orderControllers.list,
);
orderRouter.get("/:id/tracking", orderControllers.tracking);
orderRouter.get("/:id", orderControllers.getById);

export { orderRouter };
