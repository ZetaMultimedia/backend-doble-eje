import type { Request } from "express";
import { isValidObjectId } from "mongoose";
import { ORDER_STATUS, PAYMENT_STATUS } from "../models/order.model.js";
import { USER_ROLE } from "../models/user.model.js";
import { receiptServices, type ReceiptContext } from "../services/receipt.service.js";
import { receiptStorage } from "../services/receiptStorage.service.js";
import {
	extensionForMime,
	resourceTypeForMime,
	validateReceiptFile,
	type UploadedReceiptFile,
} from "../utils/receiptFile.js";
import { logReceiptError, logReceiptEvent } from "../utils/receiptLogger.js";

type Actor = NonNullable<Request["user"]>;

const DEFAULT_MAX_REPLACEMENTS = 3;

// Mismos estados en los que el cliente ve el formulario de subida (canSendReceipt
// en el frontend): el pago sigue abierto, o fue rechazado y se puede reenviar.
const UPLOADABLE: PAYMENT_STATUS[] = [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.REJECTED];

// Un comprobante que nadie empezó a revisar todavía se puede retirar.
const REMOVABLE_BY_OWNER: PAYMENT_STATUS[] = [PAYMENT_STATUS.RECEIPT_SENT];

// Sin comprobante estos estados de pago no tienen sentido, así que vuelven a PENDING.
const RESET_ON_REMOVE: PAYMENT_STATUS[] = [PAYMENT_STATUS.RECEIPT_SENT, PAYMENT_STATUS.IN_REVIEW];

// Primer envío más esta cantidad de reemplazos.
function getMaxUploads(): number {
	const value = Number(process.env.RECEIPT_MAX_REPLACEMENTS);
	return 1 + (Number.isInteger(value) && value >= 0 ? value : DEFAULT_MAX_REPLACEMENTS);
}

// Usuarios, además del dueño y el Master Admin, que pueden abrir comprobantes.
// Se listan por email en RECEIPT_VIEWER_EMAILS.
function getReceiptViewerEmails(): Set<string> {
	return new Set(
		(process.env.RECEIPT_VIEWER_EMAILS ?? "")
			.split(",")
			.map((email) => email.trim().toLowerCase())
			.filter(Boolean),
	);
}

async function loadContext(orderId: string): Promise<ReceiptContext> {
	if (!isValidObjectId(orderId)) throw new Error("ORDER-NOT-FOUND");
	const context = await receiptServices.findContext(orderId);
	if (!context) throw new Error("ORDER-NOT-FOUND");
	return context;
}

function isOwner(context: ReceiptContext, actor: Actor) {
	return context.ownerId === actor.id;
}

function canView(context: ReceiptContext, actor: Actor) {
	return (
		actor.role === USER_ROLE.MASTER_ADMIN ||
		isOwner(context, actor) ||
		getReceiptViewerEmails().has(actor.email.toLowerCase())
	);
}

// Política: solo el dueño sube o reemplaza, y solo mientras el pedido está abierto
// y su pago está pendiente o rechazado.
function assertOwnerCanUpload(context: ReceiptContext, actor: Actor) {
	if (!isOwner(context, actor)) throw new Error("RECEIPT-FORBIDDEN");
	if (context.status !== ORDER_STATUS.PENDING || !UPLOADABLE.includes(context.paymentStatus)) {
		throw new Error("RECEIPT-LOCKED");
	}
}

// Mejor esfuerzo: un archivo huérfano en Cloudinary no justifica hacer fallar el
// pedido, pero se registra en el log para poder limpiarlo.
async function removeAssetQuietly(
	publicId: string,
	mime: string,
	orderId: string,
) {
	try {
		await receiptStorage.remove({ public_id: publicId, resource_type: resourceTypeForMime(mime) });
	} catch (error) {
		logReceiptError("storage-remove-failed", error, { orderId });
	}
}

export const receiptUseCases = {
	// Se ejecuta antes de leer la subida, así quien no puede subir no hace que el
	// servidor reciba el archivo primero.
	assertCanUpload: async (orderId: string, actor: Actor) => {
		assertOwnerCanUpload(await loadContext(orderId), actor);
	},

	// Devuelve el pedido actualizado: el pago ahora está en RECEIPT_SENT.
	upload: async (orderId: string, actor: Actor, file: UploadedReceiptFile) => {
		const context = await loadContext(orderId);
		assertOwnerCanUpload(context, actor);

		const validated = validateReceiptFile(file);
		if (context.uploads >= getMaxUploads()) throw new Error("RECEIPT-REPLACE-LIMIT");

		const stored = await receiptStorage.upload(file.buffer, validated.resourceType);
		const previous = context.receipt;

		let order;
		try {
			order = await receiptServices.attach(
				orderId,
				{ paymentStatus: context.paymentStatus, publicId: previous?.public_id },
				{ url: stored.url, public_id: stored.public_id, mime_type: validated.mime, size: validated.size },
				actor.id,
			);
		} catch (error) {
			await removeAssetQuietly(stored.public_id, validated.mime, orderId);
			throw error;
		}
		if (!order) {
			// Un admin revisó el pago, o ganó otra subida: se respeta ese estado.
			await removeAssetQuietly(stored.public_id, validated.mime, orderId);
			throw new Error("RECEIPT-CONFLICT");
		}

		if (previous) await removeAssetQuietly(previous.public_id, previous.mime_type, orderId);

		logReceiptEvent(previous ? "replaced" : "uploaded", {
			orderId,
			userId: actor.id,
			mime: validated.mime,
			sizeBytes: validated.size,
		});
		return order;
	},

	// El permiso se chequea antes de buscar el comprobante, así quien no tiene acceso
	// no puede saber si el pedido tiene uno.
	getFile: async (orderId: string, actor: Actor) => {
		const context = await loadContext(orderId);
		if (!canView(context, actor)) throw new Error("RECEIPT-FORBIDDEN");
		if (!context.receipt) throw new Error("RECEIPT-NOT-FOUND");

		const { public_id, mime_type } = context.receipt;
		const buffer = await receiptStorage.fetch({
			public_id,
			resource_type: resourceTypeForMime(mime_type),
			format: extensionForMime(mime_type),
		});

		logReceiptEvent("viewed", { orderId, userId: actor.id });
		return {
			buffer,
			mime: mime_type,
			filename: `comprobante-${orderId}.${extensionForMime(mime_type)}`,
		};
	},

	// El dueño puede retirarlo mientras nadie empezó a revisarlo. El Master Admin puede
	// eliminarlo en cualquier momento (por ejemplo, un archivo equivocado o sensible).
	remove: async (orderId: string, actor: Actor) => {
		const context = await loadContext(orderId);
		const isMaster = actor.role === USER_ROLE.MASTER_ADMIN;
		if (!isMaster && !isOwner(context, actor)) throw new Error("RECEIPT-FORBIDDEN");
		if (!context.receipt) throw new Error("RECEIPT-NOT-FOUND");
		if (
			!isMaster &&
			(context.status !== ORDER_STATUS.PENDING || !REMOVABLE_BY_OWNER.includes(context.paymentStatus))
		) {
			throw new Error("RECEIPT-LOCKED");
		}

		const { public_id, mime_type } = context.receipt;
		const resetPayment =
			context.status === ORDER_STATUS.PENDING && RESET_ON_REMOVE.includes(context.paymentStatus);
		const order = await receiptServices.detach(
			orderId,
			{ paymentStatus: context.paymentStatus, publicId: public_id },
			actor.id,
			resetPayment,
		);
		// Un admin revisó el pago, o el comprobante se reemplazó, mientras tanto.
		if (!order) throw new Error("RECEIPT-CONFLICT");

		await removeAssetQuietly(public_id, mime_type, orderId);
		logReceiptEvent("deleted", { orderId, userId: actor.id });
		return order;
	},
};