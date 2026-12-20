import { PAYMENT_METHOD } from "../models/order.model.js";
import { QueryFilter } from "mongoose";
import type { Order } from "../models/order.model.js";

// Missing payment_method on an old document means the original CASH flow.
export const paymentMethodExpression = {
	$ifNull: ["$payment_method", PAYMENT_METHOD.CASH],
};

export const paymentMethodFilter = (method: PAYMENT_METHOD): QueryFilter<Order>[] => {
	const filters: QueryFilter<Order>[] = [{ payment_method: method }];
	if (method === PAYMENT_METHOD.CASH) {
		filters.push({ payment_method: { $exists: false } });
	}
	return filters;
};
