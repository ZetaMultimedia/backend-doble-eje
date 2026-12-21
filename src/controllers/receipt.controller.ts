import { NextFunction, Request, Response } from "express";
import { receiptUseCases } from "../useCases/receipt.useCases.js";
import { logReceiptError } from "../utils/receiptLogger.js";

const ERRORS: Record<string, [number, string]> = {
	"ORDER-NOT-FOUND": [404, "Orden no encontrada"],
	"RECEIPT-FORBIDDEN": [403, "No tenés acceso al comprobante de este pedido"],
	"RECEIPT-LOCKED": [409, "El comprobante ya no se puede modificar en el estado actual del pago"],
	"RECEIPT-NOT-FOUND": [404, "Este pedido no tiene comprobante"],
	"RECEIPT-REPLACE-LIMIT": [409, "Alcanzaste el máximo de envíos de comprobante para este pedido"],
	"RECEIPT-CONFLICT": [409, "El pago cambió mientras tanto. Actualizá la página y volvé a intentarlo"],
	"RECEIPT-FILE-MISSING": [400, "Adjuntá el comprobante en el campo \"receipt\""],
	"RECEIPT-EMPTY-FILE": [400, "El archivo está vacío"],
	"RECEIPT-INVALID-TYPE": [415, "Tipo de archivo no permitido. Usá JPG, PNG, WEBP o PDF"],
	"RECEIPT-INVALID-EXTENSION": [415, "La extensión del archivo no coincide con un formato permitido"],
	"RECEIPT-CONTENT-MISMATCH": [415, "El contenido del archivo no coincide con su formato"],
	"RECEIPT-FILE-TOO-LARGE": [413, "El archivo supera el tamaño máximo permitido"],
	"RECEIPT-STORAGE-UNAVAILABLE": [502, "No pudimos procesar el archivo. Probá de nuevo más tarde"],
	"RECEIPT-STORAGE-NOT-CONFIGURED": [503, "La carga de comprobantes no está disponible en este momento"],
};

function sendReceiptError(
	res: Response,
	next: NextFunction,
	error: unknown,
	event: string,
	orderId?: string,
) {
	const known = error instanceof Error ? ERRORS[error.message] : undefined;
	if (known) return res.status(known[0]).json({ message: known[1] });

	// Los fallos de Cloudinary y de la base de datos no se muestran al cliente.
	logReceiptError(event, error, { orderId });
	return next(error);
}

export const receiptControllers = {
	precheckUpload: async (req: Request, res: Response, next: NextFunction) => {
		const orderId = req.params.id as string;
		try {
			await receiptUseCases.assertCanUpload(orderId, req.user!);
			next();
		} catch (error) {
			sendReceiptError(res, next, error, "upload-precheck-failed", orderId);
		}
	},
	// Responde con el pedido actualizado, igual que los demás endpoints de pedidos.
	upload: async (req: Request, res: Response, next: NextFunction) => {
		const orderId = req.params.id as string;
		try {
			if (!req.file) throw new Error("RECEIPT-FILE-MISSING");
			const order = await receiptUseCases.upload(orderId, req.user!, req.file);
			res.status(201).json(order);
		} catch (error) {
			sendReceiptError(res, next, error, "upload-failed", orderId);
		}
	},
	download: async (req: Request, res: Response, next: NextFunction) => {
		const orderId = req.params.id as string;
		try {
			const file = await receiptUseCases.getFile(orderId, req.user!);
			res.set({
				"Content-Type": file.mime,
				"Content-Length": String(file.buffer.length),
				"Content-Disposition": `inline; filename="${file.filename}"`,
				// Un documento de pago no debe guardarse en cachés compartidas ni en proxies.
				"Cache-Control": "private, no-store",
				"X-Content-Type-Options": "nosniff",
			});
			res.status(200).send(file.buffer);
		} catch (error) {
			sendReceiptError(res, next, error, "download-failed", orderId);
		}
	},
	remove: async (req: Request, res: Response, next: NextFunction) => {
		const orderId = req.params.id as string;
		try {
			const order = await receiptUseCases.remove(orderId, req.user!);
			res.status(200).json(order);
		} catch (error) {
			sendReceiptError(res, next, error, "delete-failed", orderId);
		}
	},
};