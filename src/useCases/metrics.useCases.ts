import { Types } from "mongoose";
import { ORDER_STATUS } from "../models/order.model.js";
import { metricsServices, OrderMatch } from "../services/metrics.service.js";
import { paymentMethodFilter } from "../utils/payment.js";

interface MetricsFilters {
	from?: string;
	to?: string;
	zone?: string;
	customer?: string;
	product?: string;
	method?: "CASH" | "DIRECT_WIRE";
	status?: "CONFIRMED" | "PENDING" | "CANCELLED" | "REJECTED";
	limit?: number;
}

// Argentina no usa horario de verano: el día siempre es UTC-3.
const UTC_OFFSET = "-03:00";
const LOW_STOCK = 5;
const DEFAULT_LIMIT = 10;

// REJECTED todavía no existe en el pedido: no coincide con ninguno.
const ORDER_STATUSES_BY_PAYMENT = {
	CONFIRMED: [ORDER_STATUS.PAID],
	PENDING: [ORDER_STATUS.PENDING],
	CANCELLED: [ORDER_STATUS.CANCELLED],
	REJECTED: [],
};

// Cada pedido cuenta en una sola zona: la más chica que contiene la entrega.
async function ordersByZone() {
	const zones = await metricsServices.zones();
	const found = await Promise.all(zones.map((zone) => metricsServices.ordersInArea(zone.area)));
	const assigned = new Set<string>();
	return zones.map((zone, index) => {
		const orderIds = (found[index] ?? []).filter((id) => !assigned.has(String(id)));
		orderIds.forEach((id) => assigned.add(String(id)));
		return { zone, orderIds };
	});
}

async function buildMatch(filters: MetricsFilters): Promise<OrderMatch> {
	const { from, to, zone, customer, product, method, status } = filters;
	const match: OrderMatch = {};

	if (from || to) {
		match.createdAt = {
			...(from && { $gte: new Date(`${from}T00:00:00.000${UTC_OFFSET}`) }),
			...(to && { $lte: new Date(`${to}T23:59:59.999${UTC_OFFSET}`) }),
		};
	}
	if (customer) match.user_id = new Types.ObjectId(customer);
	if (product) match["items.product_id"] = new Types.ObjectId(product);
	if (method) match.$or = paymentMethodFilter(method) as OrderMatch[];
	if (status) match.status = { $in: ORDER_STATUSES_BY_PAYMENT[status] };
	if (zone) {
		const entry = (await ordersByZone()).find((item) => String(item.zone._id) === zone);
		if (!entry) throw new Error("ZONE-NOT-FOUND");
		match._id = { $in: entry.orderIds };
	}
	return match;
}

export const metricsUseCases = {
	summary: async (filters: MetricsFilters) => {
		const match = await buildMatch(filters);
		const [sales, payments, reservations, stock, coupons] = await Promise.all([
			metricsServices.sales(match),
			metricsServices.payments(match),
			metricsServices.reservations(match),
			metricsServices.stock(filters.product, LOW_STOCK),
			metricsServices.coupons(match),
		]);
		return { sales, payments, reservations, stock, coupons };
	},

	zones: async (filters: MetricsFilters) => {
		const match = await buildMatch(filters);
		const entries = (await ordersByZone()).filter(
			({ zone }) => !filters.zone || String(zone._id) === filters.zone,
		);
		const zones = await Promise.all(
			entries.map(async ({ zone, orderIds }) => {
				const scoped: OrderMatch = { $and: [match, { _id: { $in: orderIds } }] };
				const [sales, payments] = await Promise.all([
					metricsServices.sales(scoped),
					metricsServices.payments(scoped),
				]);
				return {
					zoneId: zone._id,
					name: zone.name,
					active: zone.active,
					deliveryDays: zone.deliveryDays,
					deliveries: orderIds.length,
					sales,
					payments,
				};
			}),
		);
		// Ventas sin ubicación de entrega o fuera de toda zona.
		const located = entries.flatMap(({ orderIds }) => orderIds);
		const unassigned = filters.zone
			? []
			: await metricsServices.sales({ $and: [match, { _id: { $nin: located } }] });
		return { zones, unassigned };
	},

	activity: async (filters: MetricsFilters) => ({
		days: await metricsServices.activity(await buildMatch(filters)),
	}),

	customers: async (filters: MetricsFilters) => ({
		customers: await metricsServices.customers(await buildMatch(filters), filters.limit ?? DEFAULT_LIMIT),
	}),

	products: async (filters: MetricsFilters) => {
		const match = await buildMatch(filters);
		const [products, kits, kitComponents] = await Promise.all([
			metricsServices.products(match, filters.limit ?? DEFAULT_LIMIT, filters.product),
			metricsServices.kits(match),
			metricsServices.kitComponents(match, filters.product),
		]);
		return { products, kits, kitComponents };
	},
};

export type { MetricsFilters };