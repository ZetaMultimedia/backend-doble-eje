import { Router } from "express";
import { authorizeRoles, verifyToken } from "../middleware/jwt.js";
import { validateOrder } from "../middleware/order.middleware.js";
import { orderControllers } from "../controllers/oder.controller.js";
import { USER_ROLE } from "../models/user.model.js";

const orderRouter = Router();

orderRouter.use(verifyToken);
orderRouter.post("/", validateOrder, orderControllers.create);
orderRouter.get("/me", orderControllers.listMine);
orderRouter.get(
  "/",
  authorizeRoles(USER_ROLE.ADMIN),
  orderControllers.list,
);
orderRouter.get("/:id", orderControllers.getById);

export { orderRouter };