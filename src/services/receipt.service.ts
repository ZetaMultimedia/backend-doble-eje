import { Types, UpdateQuery } from "mongoose";
import {
	Order,
	ORDER_STATUS,
	OrderModel,
	PAYMENT_STATUS,
	type PaymentReceipt,
} from "../models/order.model.js";

// Lo que las reglas de comprobantes necesitan saber de un pedido.
interface ReceiptContext {
	ownerId: string;
	status: ORDER_STATUS;
	paymentStatus: PAYMENT_STATUS;
	// Cuántas veces se envió un comprobante (eventos RECEIPT_SENT en el historial de
	// pagos). Sigue contando aunque se borre el comprobante, así que borrar y volver a
	// subir no sirve para esquivar el límite de reemplazos.
	uploads: number;
	receipt?: PaymentReceipt;
}

type ReceiptFileData = Pick<PaymentReceipt, "url" | "public_id" | "mime_type" | "size">;

// Los pedidos guardados antes de la tarjeta de pagos no tienen payment_status: se
// consideran PENDING (misma regla que order.service).
const paymentStatusFilter = (status: PAYMENT_STATUS) =>
	status === PAYMENT_STATUS.PENDING ? { $in: [PAYMENT_STATUS.PENDING, null] } : status;

export const receiptServices = {
	findContext: async (orderId: string): Promise<ReceiptContext | null> => {
		const order = await OrderModel.findById(orderId)
			.select("user_id status payment_status payment_history receipt")
			.lean();
		if (!order) return null;
		return {
			ownerId: String(order.user_id),
			status: order.status,
			paymentStatus: order.payment_status ?? PAYMENT_STATUS.PENDING,
			uploads: (order.payment_history ?? []).filter(
				(event) => event.to === PAYMENT_STATUS.RECEIPT_SENT,
			).length,
			receipt: order.receipt,
		};
	},

	// Guarda el comprobante y pasa el pago a RECEIPT_SENT en una sola actualización.
	// El filtro incluye el estado de pago y el comprobante que se leyeron, así que si
	// un admin revisó el pago o ganó otra subida mientras tanto, no coincide con nada
	// y devuelve null.
	attach: async (
		orderId: string,
		expected: { paymentStatus: PAYMENT_STATUS; publicId?: string },
		file: ReceiptFileData,
		by: string,
	) => {
		const at = new Date();
		const update: UpdateQuery<Order> = {
			receipt: { ...file, uploaded_at: at, uploaded_by: new Types.ObjectId(by) },
			payment_status: PAYMENT_STATUS.RECEIPT_SENT,
			$push: {
				payment_history: { from: expected.paymentStatus, to: PAYMENT_STATUS.RECEIPT_SENT, by, at },
			},
			// El motivo del rechazo correspondía al comprobante anterior.
			$unset: { payment_rejection_reason: 1 },
		};
		return await OrderModel.findOneAndUpdate(
			{
				_id: new Types.ObjectId(orderId),
				status: ORDER_STATUS.PENDING,
				payment_status: paymentStatusFilter(expected.paymentStatus),
				...(expected.publicId
					? { "receipt.public_id": expected.publicId }
					: { receipt: { $exists: false } }),
			},
			update,
			{ returnDocument: "after" },
		);
	},

	// Elimina el comprobante. Con resetPayment el pago vuelve a PENDING, porque un pago
	// con "comprobante enviado" sin comprobante no tiene sentido.
	detach: async (
		orderId: string,
		expected: { paymentStatus: PAYMENT_STATUS; publicId: string },
		by: string,
		resetPayment: boolean,
	) => {
		const update: UpdateQuery<Order> = { $unset: { receipt: 1 } };
		if (resetPayment) {
			update.payment_status = PAYMENT_STATUS.PENDING;
			update.$push = {
				payment_history: {
					from: expected.paymentStatus,
					to: PAYMENT_STATUS.PENDING,
					by,
					at: new Date(),
				},
			};
		}
		return await OrderModel.findOneAndUpdate(
			{
				_id: new Types.ObjectId(orderId),
				payment_status: paymentStatusFilter(expected.paymentStatus),
				"receipt.public_id": expected.publicId,
			},
			update,
			{ returnDocument: "after" },
		);
	},
};

export type { ReceiptContext, ReceiptFileData };