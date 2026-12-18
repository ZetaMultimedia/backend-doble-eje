import { PipelineStage, QueryFilter, Types } from "mongoose";
import { DeliveryLocationModel } from "../models/destination.models.js";
import { KitModel } from "../models/kit.model.js";
import { Order, ORDER_STATUS, OrderModel } from "../models/order.model.js";
import { ProductModel } from "../models/product.model.js";
import { USER_ROLE, UserModel } from "../models/user.model.js";
import { ZoneArea, ZoneModel } from "../models/zone.model.js";
import { paymentMethodExpression } from "../utils/payment.js";

type OrderMatch = QueryFilter<Order>;

const TIMEZONE = "America/Argentina/Tucuman";

// payment_status lo va a guardar la tarjeta de pagos. Mientras no exista, un
// pedido sin ese dato se toma como PENDING. Si usa otro nombre, cambiarlo acá.
const PAYMENT_METHOD = { $cond: ["$cash_payment", "CASH", "DIRECT_WIRE"] };
const PAYMENT_STATUS = {
	$switch: {
		branches: [
			{ case: { $eq: ["$status", ORDER_STATUS.CANCELLED] }, then: "CANCELLED" },
			{ case: { $eq: ["$payment_status", "REJECTED"] }, then: "REJECTED" },
			// Solo el pedido PAID está confirmado: un comprobante enviado no alcanza.
			{ case: { $eq: ["$status", ORDER_STATUS.PAID] }, then: "APPROVED" },
		],
		default: { $ifNull: ["$payment_status", "PENDING"] },
	},
};

// Una venta es solo un pedido con pago aprobado. Se combina con $and para
// que un filtro por estado nunca pueda sumar pendientes o cancelados.
const confirmed = (match: OrderMatch): PipelineStage.Match => ({
	$match: { $and: [match, { $expr: { $eq: [PAYMENT_STATUS, "APPROVED"] } }] },
});

export const metricsServices = {
	// Todos los estados, separados por método y estado de pago.
    paymentStatusIs: (status: string) => ({ $eq: [PAYMENT_STATUS, status] }),
	payments: async (match: OrderMatch) =>
		OrderModel.aggregate([
			{ $match: match },
			{
				$group: {
					_id: { paymentMethod: PAYMENT_METHOD, paymentStatus: PAYMENT_STATUS, currency: "$currency" },
					orders: { $sum: 1 },
					amount: { $sum: "$total" },
				},
			},
			{ $replaceWith: { $mergeObjects: ["$_id", { orders: "$orders", amount: "$amount" }] } },
			{ $sort: { paymentMethod: 1, paymentStatus: 1, currency: 1 } },
		]),

	sales: async (match: OrderMatch) =>
		OrderModel.aggregate([
			confirmed(match),
			{
				$group: {
					_id: "$currency",
					orders: { $sum: 1 },
					revenue: { $sum: "$total" },
					averageTicket: { $avg: "$total" },
					units: { $sum: { $sum: "$items.quantity" } },
				},
			},
			{
				$project: {
					_id: 0,
					currency: "$_id",
					orders: 1,
					revenue: 1,
					averageTicket: { $round: ["$averageTicket", 2] },
					units: 1,
				},
			},
			{ $sort: { currency: 1 } },
		]),

	// Reservas: pedidos pendientes, que ya descontaron stock.
	reservations: async (match: OrderMatch) => {
		const [result] = await OrderModel.aggregate<{ orders: number; units: number }>([
			{ $match: { $and: [match, { status: ORDER_STATUS.PENDING }] } },
			{ $group: { _id: null, orders: { $sum: 1 }, units: { $sum: { $sum: "$items.quantity" } } } },
			{ $project: { _id: 0 } },
		]);
		return result ?? { orders: 0, units: 0 };
	},

	// Foto actual del stock: no depende del período.
	stock: async (productId: string | undefined, lowStock: number) => {
		const [result] = await ProductModel.aggregate<{
			activeProducts: number;
			units: number;
			outOfStock: number;
			lowStock: number;
		}>([
			{ $match: { active: true, ...(productId && { _id: new Types.ObjectId(productId) }) } },
			{
				$group: {
					_id: null,
					activeProducts: { $sum: 1 },
					units: { $sum: "$stock" },
					outOfStock: { $sum: { $cond: [{ $eq: ["$stock", 0] }, 1, 0] } },
					lowStock: {
						$sum: { $cond: [{ $and: [{ $gt: ["$stock", 0] }, { $lte: ["$stock", lowStock] }] }, 1, 0] },
					},
				},
			},
			{ $project: { _id: 0 } },
		]);
		return result ?? { activeProducts: 0, units: 0, outOfStock: 0, lowStock: 0 };
	},

	coupons: async (match: OrderMatch) =>
		OrderModel.aggregate([
			confirmed(match),
			{ $match: { coupon: { $nin: [null, ""] } } },
			{
				$group: {
					_id: { code: "$coupon", paymentMethod: PAYMENT_METHOD, currency: "$currency" },
					orders: { $sum: 1 },
										revenue: { $sum: "$total" },
					discount: { $sum: { $ifNull: ["$discount", 0] } },
				},
			},
			{
				$replaceWith: {
					$mergeObjects: ["$_id", { orders: "$orders", revenue: "$revenue", discount: "$discount" }],
				},
			},
			{ $sort: { revenue: -1 } },
		]),

	activity: async (match: OrderMatch) =>
		OrderModel.aggregate([
			{ $match: match },
			{
				$group: {
					_id: {
						date: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: TIMEZONE } },
						paymentMethod: PAYMENT_METHOD,
						paymentStatus: PAYMENT_STATUS,
						currency: "$currency",
					},
					orders: { $sum: 1 },
					amount: { $sum: "$total" },
				},
			},
			{ $replaceWith: { $mergeObjects: ["$_id", { orders: "$orders", amount: "$amount" }] } },
			{ $sort: { date: 1, paymentMethod: 1, paymentStatus: 1 } },
		]),

	// Solo clientes: un pedido manual sin email queda a nombre del admin.
	customers: async (match: OrderMatch, limit: number) =>
		OrderModel.aggregate([
			confirmed(match),
			{
				$group: {
					_id: { userId: "$user_id", currency: "$currency" },
					orders: { $sum: 1 },
					revenue: { $sum: "$total" },
					lastPurchase: { $max: "$createdAt" },
				},
			},
			{ $lookup: { from: UserModel.collection.name, localField: "_id.userId", foreignField: "_id", as: "user" } },
			{ $unwind: "$user" },
			{ $match: { "user.role": USER_ROLE.CLIENT } },
			{ $sort: { revenue: -1 } },
			{ $limit: limit },
			{
				$project: {
					_id: 0,
					userId: "$_id.userId",
					currency: "$_id.currency",
					firstName: "$user.firstName",
					lastName: "$user.lastName",
					email: "$user.email",
					orders: 1,
					revenue: 1,
					lastPurchase: 1,
				},
			},
		]),

	// items ya incluye los componentes de los kits: es el total por producto.
	products: async (match: OrderMatch, limit: number, productId?: string) =>
		OrderModel.aggregate([
			confirmed(match),
			{ $unwind: "$items" },
			...(productId ? [{ $match: { "items.product_id": new Types.ObjectId(productId) } }] : []),
			{
				$group: {
					_id: { productId: "$items.product_id", currency: "$currency" },
					name: { $last: "$items.name" },
					units: { $sum: "$items.quantity" },
					revenue: { $sum: "$items.subtotal" },
					orders: { $addToSet: "$_id" },
				},
			},
			{ $sort: { units: -1, revenue: -1 } },
			{ $limit: limit },
			{ $lookup: { from: ProductModel.collection.name, localField: "_id.productId", foreignField: "_id", as: "product" } },
			{
				$project: {
					_id: 0,
					productId: "$_id.productId",
					currency: "$_id.currency",
					categoryId: { $first: "$product.category_id" },
					stock: { $first: "$product.stock" },
					name: 1,
					units: 1,
					revenue: 1,
					orders: { $size: "$orders" },
				},
			},
		]),

	// kitId null = kit armado sin regla asociada.
		kits: async (match: OrderMatch, kitId?: string) =>
		OrderModel.aggregate([
			confirmed(match),
			{ $unwind: "$kits" },
			...(kitId ? [{ $match: { "kits.kit_id": new Types.ObjectId(kitId) } }] : []),
			{
				$group: {
					_id: { kitId: "$kits.kit_id", currency: "$kits.currency" },
					quantity: { $sum: "$kits.quantity" },
					revenue: { $sum: "$kits.total" },
				},
			},
			{ $lookup: { from: KitModel.collection.name, localField: "_id.kitId", foreignField: "_id", as: "kit" } },
			{
				$project: {
					_id: 0,
					kitId: { $ifNull: ["$_id.kitId", null] },
					currency: "$_id.currency",
					name: { $ifNull: [{ $first: "$kit.name" }, "Kit sin regla"] },
					quantity: 1,
					revenue: 1,
				},
			},
			{ $sort: { quantity: -1 } },
		]),

		kitComponents: async (match: OrderMatch, productId?: string, kitId?: string) =>
		OrderModel.aggregate([
			confirmed(match),
			{ $unwind: "$kits" },
			...(kitId ? [{ $match: { "kits.kit_id": new Types.ObjectId(kitId) } }] : []),
			{ $unwind: "$kits.components" },
			...(productId ? [{ $match: { "kits.components.product_id": new Types.ObjectId(productId) } }] : []),
			{
				$group: {
					_id: { kitId: "$kits.kit_id", productId: "$kits.components.product_id", currency: "$kits.currency" },
					name: { $last: "$kits.components.name" },
					units: { $sum: "$kits.components.quantity" },
					revenue: { $sum: "$kits.components.subtotal" },
				},
			},
			{
				$project: {
					_id: 0,
					kitId: { $ifNull: ["$_id.kitId", null] },
					productId: "$_id.productId",
					currency: "$_id.currency",
					name: 1,
					units: 1,
					revenue: 1,
				},
			},
			{ $sort: { units: -1 } },
		]),

	zones: async () => ZoneModel.find().sort({ areaKm2: 1, createdAt: 1 }).lean(),

	ordersInArea: async (area: ZoneArea) =>
		(await DeliveryLocationModel.find({
			location: { $geoWithin: { $geometry: area } },
		}).distinct("order")) as unknown as Types.ObjectId[],
};

export type { OrderMatch };