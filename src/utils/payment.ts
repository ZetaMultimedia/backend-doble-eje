import { PAYMENT_METHOD } from "../models/order.model.js";

// Payment method of an order inside an aggregation. Orders saved before
// 52 - endpoint/payment only have cash_payment (true = cash, else transfer).
export const paymentMethodExpression = {
	$ifNull: ["$payment_method", { $cond: ["$cash_payment", PAYMENT_METHOD.CASH, PAYMENT_METHOD.DIRECT_WIRE] }],
};

// Same rule as a find() filter.
export const paymentMethodFilter = (method: `${PAYMENT_METHOD}`) => [
	{ payment_method: method },
	{
		payment_method: { $exists: false },
		cash_payment: method === PAYMENT_METHOD.CASH ? true : { $ne: true },
	},
];
