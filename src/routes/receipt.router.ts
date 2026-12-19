import { Router } from "express";
import { receiptControllers } from "../controllers/receipt.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import {
	createReceiptReadRateLimiter,
	createReceiptWriteRateLimiter,
	uploadReceiptFile,
} from "../middleware/receipt.middleware.js";

// Se monta en /api/orders junto al router de pedidos. La autenticación se pone por
// ruta (no con router.use) para que nunca corra en rutas que no son de comprobantes.
const receiptRouter = Router();
const writeLimiter = createReceiptWriteRateLimiter();
const readLimiter = createReceiptReadRateLimiter();

// Subir, o volver a enviar si el pago fue rechazado.
receiptRouter.post(
	"/:id/receipt",
	requireAuth,
	writeLimiter,
	receiptControllers.precheckUpload,
	uploadReceiptFile,
	receiptControllers.upload,
);
// Única forma de abrir el archivo: pasa por el backend.
receiptRouter.get("/:id/receipt", requireAuth, readLimiter, receiptControllers.download);
receiptRouter.delete("/:id/receipt", requireAuth, writeLimiter, receiptControllers.remove);

export { receiptRouter };