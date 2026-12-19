// Los comprobantes son documentos de pago. Los logs solo llevan ids y datos técnicos:
// nunca el nombre del archivo, la URL ni el public_id de Cloudinary, ni el email del usuario.
interface ReceiptLogFields {
	orderId?: string;
	userId?: string;
	mime?: string;
	sizeBytes?: number;
	replaceCount?: number;
}

const SCOPE = "payment-receipts";

function logReceiptEvent(event: string, fields: ReceiptLogFields = {}) {
	console.info(JSON.stringify({ scope: SCOPE, event, ...fields }));
}

function logReceiptError(event: string, error: unknown, fields: ReceiptLogFields = {}) {
	const detail =
		error instanceof Error
			? { name: error.name, message: error.message.slice(0, 200) }
			: { name: "UnknownError" };
	console.error(JSON.stringify({ scope: SCOPE, event, ...fields, error: detail }));
}

export type { ReceiptLogFields };
export { logReceiptError, logReceiptEvent };