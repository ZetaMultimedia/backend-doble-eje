import { Router } from "express";
import { ADMIN_ROLES, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import { validateOrder } from "../middleware/order.middleware.js";
import { orderControllers } from "../controllers/oder.controller.js";

const orderRouter = Router();

orderRouter.use(requireAuth);
orderRouter.post("/", validateOrder, orderControllers.create);
orderRouter.post("/manual", requireRoles(...ADMIN_ROLES), validateOrder, orderControllers.createManual);
orderRouter.patch("/:id/status", requireRoles(...ADMIN_ROLES), orderControllers.updateStatus);
orderRouter.get("/me", orderControllers.listMine);
orderRouter.get(
  "/",
  requireRoles(...ADMIN_ROLES),
  orderControllers.list,
);
orderRouter.get("/:id", orderControllers.getById);

export { orderRouter };