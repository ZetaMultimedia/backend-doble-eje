import { isValidObjectId, Types } from "mongoose";
import { ORDER_STATUS, Order, OrderItem, PAYMENT_METHOD, PAYMENT_STATUS } from "../models/order.model.js";
import { ADMIN_ROLES } from "../middleware/auth.middleware.js";
import { USER_ROLE, UserModel } from "../models/user.model.js";
import { orderServices } from "../services/order.service.js";
import { productServices } from "../services/product.service.js";
import { couponServices } from "../services/coupon.service.js";
import { couponUseCases } from "./coupon.useCases.js";
import { kitUseCases } from "./kit.useCases.js";
import { KitOrderSnapshot } from "../models/order.model.js";
import { CURRENCY } from "../models/product.model.js";
import { ZoneModel } from "../models/zone.model.js";
import { NOTIFICATION_EVENT } from "../models/notification.model.js";
import { notificationEventService } from "../services/notificationEvent.service.js";
import { publicPaymentConfig } from "../config/payment.config.js";
import { businessHoursSettingsService } from "../services/businessHoursSettings.service.js";
import { validateScheduledDate } from "../services/businessHours.service.js";

type ManualData = Partial<Pick<Order,
	"source" | "customer_name" | "history" | "payment_method" |
	"delivery_address" | "delivery_zone_id" | "delivery_zone_name" |
	"scheduled_delivery_date" | "scheduled_delivery_day"
>> & {
	// Coupon code typed by the customer. The discount is always computed here.
	coupon?: string;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

// What an admin can do with each payment status. The customer moves it to
// RECEIPT_SENT when uploading a receipt (53); APPROVED and CANCELLED are final.
const PAYMENT_TRANSITIONS: Record<PAYMENT_STATUS, PAYMENT_STATUS[]> = {
	PENDING: [PAYMENT_STATUS.APPROVED, PAYMENT_STATUS.REJECTED],
	RECEIPT_SENT: [PAYMENT_STATUS.IN_REVIEW, PAYMENT_STATUS.APPROVED, PAYMENT_STATUS.REJECTED],
	IN_REVIEW: [PAYMENT_STATUS.APPROVED, PAYMENT_STATUS.REJECTED],
	REJECTED: [PAYMENT_STATUS.APPROVED],
	APPROVED: [],
	CANCELLED: [],
};

// Stock an order holds. items already include the components of its kits
// (create() reserves one line per product), so kits aren't counted again.
function reservedQuantities(order: Pick<Order, "items">) {
	const quantities = new Map<string, number>();
	for (const item of order.items) {
		const id = String(item.product_id);
		quantities.set(id, (quantities.get(id) ?? 0) + item.quantity);
	}
	return [...quantities];
}

async function validateDeliveryDate(date: Date) {
	const result = validateScheduledDate(
		date,
		new Date(),
		await businessHoursSettingsService.getConfig(),
	);
	if (!result.ok) throw new Error(`SCHEDULED-DATE-${result.code}`);
}

interface newOrderItem {
	product_id: string;
	quantity: number;
}

interface NewKit {
	kit_id?: string;
	rule_id?: string;
	quantity?: number;
	components: newOrderItem[];
}

export const orderUseCases = {
	create: async (
		userId: string,
		requestedItems: newOrderItem[] = [],
		requestedKits: NewKit[] = [],
		extra: ManualData = {},
	) => {
		const items: OrderItem[] = [];
		const kits: KitOrderSnapshot[] = [];
		let currency: string | undefined;

		// Repeated lines are added up so they can't get around the stock check.
		const quantities = new Map<string, number>();
		for (const { product_id, quantity } of requestedItems) {
			quantities.set(product_id, (quantities.get(product_id) ?? 0) + quantity);
		}

		for (const requestedKit of requestedKits) {
			if (!requestedKit.kit_id && !requestedKit.rule_id) {
				throw new Error("KIT-VALIDATION");
			}
			const validation = await kitUseCases.validate({
				kit_id: requestedKit.kit_id,
				rule_id: requestedKit.rule_id,
				quantity: requestedKit.quantity,
				components: requestedKit.components,
			});
			if (!validation.valid) throw new Error("KIT-VALIDATION");
			if (validation.currency) {
				if (currency && currency !== validation.currency) throw new Error("MIXED-CURRENCIES");
				currency = validation.currency;
			}

			const snapshotComponents: OrderItem[] = [];
			for (const component of validation.components) {
				quantities.set(component.product_id, (quantities.get(component.product_id) ?? 0) + component.quantity);
				const snapshotQuantity = component.quantity;
				snapshotComponents.push({
					product_id: new Types.ObjectId(component.product_id),
					name: component.name,
					unit_price: component.unit_price,
					price: component.unit_price,
					quantity: snapshotQuantity,
					subtotal: component.subtotal,
					category_id: component.category_id ? new Types.ObjectId(component.category_id) : undefined,
					category_name: component.category_name ?? undefined,
					subcategory_id: component.subcategory_id
						? new Types.ObjectId(component.subcategory_id)
						: undefined,
					subcategory_name: component.subcategory_name ?? undefined,
				});
			}
			kits.push({
				kit_id: requestedKit.kit_id || requestedKit.rule_id
					? new Types.ObjectId(requestedKit.kit_id ?? requestedKit.rule_id)
					: undefined,
				name: validation.kit_name,
				quantity: validation.quantity,
				currency: validation.currency as never,
				total: validation.total,
				components: snapshotComponents,
			});
		}

		for (const [product_id, quantity] of quantities) {
			const requestedItem = { product_id, quantity };
			const product = await productServices.findById(requestedItem.product_id);
			if (!product || !product.active) throw new Error("PRODUCT-NOT-AVAILABLE");
			if (requestedItem.quantity > product.stock) {
				throw new Error("INSUFFICIENT-STOCK");
			}
			if (currency && currency !== product.currency) {
				throw new Error("MIXED-CURRENCIES");
			}
			currency = product.currency;

			items.push({
				product_id: new Types.ObjectId(requestedItem.product_id),
				name: product.name,
				unit_price: product.price,
				quantity: requestedItem.quantity,
				subtotal: product.price * requestedItem.quantity,
			});
		}

		const { coupon: couponCode, ...orderExtra } = extra;
		const subtotal = round2(items.reduce((sum, item) => sum + item.subtotal, 0));

		// 45 - endpoint/coupons: the discount comes from the coupon rules and the
		// prices in the database, never from the frontend (same numbers as the
		// cart's POST /api/coupons/validate).
		let coupon: { code: string; discount: number } | null = null;
		if (couponCode) {
			const priced = await couponUseCases.validate({
				code: couponCode,
				userId,
				items: requestedItems,
				kits: requestedKits.map((kit) => ({ quantity: kit.quantity ?? 1, components: kit.components })),
			});
			coupon = { code: priced.code, discount: Math.min(round2(priced.discount), subtotal) };
		}

		// Everything taken so far is given back if a later step fails, so a
		// failed order never keeps stock or a coupon use.
		const reserved: [string, number][] = [];
		let couponRedeemed = false;
		const rollback = async () => {
			await Promise.all(reserved.map(([id, quantity]) => productServices.releaseStock(id, quantity)));
			if (couponRedeemed && coupon) await couponServices.release(coupon.code);
		};

		try {
			for (const [productId, quantity] of quantities) {
				const ok = await productServices.reserveStock(productId, quantity);
				if (!ok) throw new Error("INSUFFICIENT-STOCK");
				reserved.push([productId, quantity]);
			}
			// One atomic update: two orders can't both take the last use.
			if (coupon) {
				const redeemed = await couponServices.redeem(coupon.code);
				if (!redeemed) throw new Error("COUPON-EXHAUSTED");
				couponRedeemed = true;
			}
			const discount = coupon?.discount ?? 0;
			const created = await orderServices.create({
				user_id: new Types.ObjectId(userId),
				items,
				subtotal,
				discount,
				total: round2(subtotal - discount),
				currency: currency as CURRENCY,
				coupon: coupon?.code,
				status: ORDER_STATUS.PENDING,
				kits,
				...orderExtra,
				// Cash is the default flow. Either way the payment starts pending
				// until an admin confirms it.
				payment_method: orderExtra.payment_method ?? PAYMENT_METHOD.CASH,
				payment_status: PAYMENT_STATUS.PENDING,
			});
			void notificationEventService
				.emit({
					userId,
					event: NOTIFICATION_EVENT.PAYMENT_PENDING,
					data: {
						orderId: String(created._id),
						paymentMethod: created.payment_method,
						amount: created.total,
						currency: created.currency,
						...publicPaymentConfig,
					},
					dedupeKey: `order:${String(created._id)}:payment-pending`,
				})
				.catch((error) => console.error("Error al crear notificación de pago pendiente", error));
			return created;
		} catch (error) {
			await rollback();
			throw error;
		}
	},
		createManual: async (
		adminId: string,
		items: newOrderItem[],
		customer: { email?: string; name?: string },
		paymentMethod?: PAYMENT_METHOD,
	) => {
		let ownerId = adminId;
		if (customer.email) {
			const user = await UserModel.findOne({ email: customer.email.trim().toLowerCase() });
			if (!user) throw new Error("CUSTOMER-NOT-FOUND");
			ownerId = String(user._id);
		}
		return await orderUseCases.create(ownerId, items, [], {
			source: "MANUAL",
			customer_name: customer.name,
			payment_method: paymentMethod,
			history: [{ to: ORDER_STATUS.PENDING, by: new Types.ObjectId(adminId), at: new Date() }],
		});
	},
	updateStatus: async (
			id: string,
			status: ORDER_STATUS,
			adminId: string,
			deliveryInput: {
				delivery_address?: string;
				delivery_zone_id?: string;
				delivery_zone_name?: string;
				scheduled_delivery_date?: Date;
				scheduled_delivery_day?: number;
			} = {},
		) => {
		if (!isValidObjectId(id)) throw new Error("ORDER-NOT-FOUND");
		if (deliveryInput.scheduled_delivery_date !== undefined) {
			await validateDeliveryDate(deliveryInput.scheduled_delivery_date);
		}
		const order = await orderServices.getById(id);
		if (!order) throw new Error("ORDER-NOT-FOUND");
			const transitions: Record<ORDER_STATUS, ORDER_STATUS[]> = {
				PENDING: [ORDER_STATUS.PENDING, ORDER_STATUS.PAID, ORDER_STATUS.SCHEDULED, ORDER_STATUS.CANCELLED],
				// Scheduling from the distribution board includes preparation; keep
				// this transition usable for already-approved demo and manual orders.
				PAID: [ORDER_STATUS.PREPARING, ORDER_STATUS.SCHEDULED, ORDER_STATUS.CANCELLED],
				PREPARING: [ORDER_STATUS.SCHEDULED, ORDER_STATUS.CANCELLED],
				SCHEDULED: [ORDER_STATUS.IN_DISTRIBUTION, ORDER_STATUS.CANCELLED],
				IN_DISTRIBUTION: [ORDER_STATUS.DELIVERED, ORDER_STATUS.CANCELLED],
				DELIVERED: [],
				CANCELLED: [],
			};
			const current = order.status;
			const target = status;
			const allowed = transitions[current] as string[] | undefined;
			if (!allowed?.includes(target) && !allowed?.includes(status)) throw new Error("INVALID-TRANSITION");
			let deliveryZoneId: Types.ObjectId | undefined;
			let deliveryZoneName = deliveryInput.delivery_zone_name;
			if (deliveryInput.delivery_zone_id) {
				deliveryZoneId = new Types.ObjectId(deliveryInput.delivery_zone_id);
				if (!deliveryZoneName) {
					const zone = await ZoneModel.findById(deliveryZoneId).select("name");
					deliveryZoneName = zone?.name;
				}
			}
			const delivery = {
				...(deliveryInput.delivery_address !== undefined && { delivery_address: deliveryInput.delivery_address }),
				...(deliveryZoneId && { delivery_zone_id: deliveryZoneId }),
				...(deliveryZoneName && { delivery_zone_name: deliveryZoneName }),
				...(deliveryInput.scheduled_delivery_date !== undefined && { scheduled_delivery_date: deliveryInput.scheduled_delivery_date }),
				...(deliveryInput.scheduled_delivery_day !== undefined && { scheduled_delivery_day: deliveryInput.scheduled_delivery_day }),
			};
		const updated = await orderServices.changeStatus(
			id,
			order.status,
			status,
			adminId,
			order.payment_status ?? PAYMENT_STATUS.PENDING,
				delivery,
		);
		if (!updated) throw new Error("INVALID-TRANSITION");
		// Only the request that changed the status gets here, so a cancelled
		// order gives its stock and its coupon use back exactly once.
		if (status === ORDER_STATUS.CANCELLED) {
			await Promise.all(
				reservedQuantities(updated).map(([productId, quantity]) => productServices.releaseStock(productId, quantity)),
			);
			if (updated.coupon) await couponServices.release(updated.coupon);
		}
		if (status === ORDER_STATUS.SCHEDULED && updated.scheduled_delivery_date) {
			const scheduledAt = new Date(updated.scheduled_delivery_date);
			void notificationEventService
				.emit({
					userId: String(updated.user_id),
					event: NOTIFICATION_EVENT.SHIPPING_SCHEDULED,
					data: {
						orderId: String(updated._id),
						scheduledDeliveryDate: scheduledAt.toISOString(),
						scheduledDeliveryDay: updated.scheduled_delivery_day,
					},
					scheduledAt,
					dedupeKey: `order:${String(updated._id)}:shipping-scheduled:${scheduledAt.toISOString()}`,
				})
				.catch((error) => console.error("Error al crear notificación de entrega programada", error));
		}
		return updated;
	},
	updateDelivery: async (
		id: string,
		deliveryInput: {
			delivery_address?: string;
			delivery_zone_id?: string | null;
			delivery_zone_name?: string;
			scheduled_delivery_date?: Date;
			scheduled_delivery_day?: number;
		},
	) => {
		if (!isValidObjectId(id)) throw new Error("ORDER-NOT-FOUND");
		if (deliveryInput.scheduled_delivery_date !== undefined) {
			await validateDeliveryDate(deliveryInput.scheduled_delivery_date);
		}
		const deliveryZoneId = deliveryInput.delivery_zone_id
			? new Types.ObjectId(deliveryInput.delivery_zone_id)
			: undefined;
		let deliveryZoneName = deliveryInput.delivery_zone_name;
		if (deliveryZoneId && !deliveryZoneName) {
			const zone = await ZoneModel.findById(deliveryZoneId).select("name");
			deliveryZoneName = zone?.name;
		}
		const updated = await orderServices.updateDelivery(id, {
			...(deliveryInput.delivery_address !== undefined && { delivery_address: deliveryInput.delivery_address }),
			...(deliveryZoneId && { delivery_zone_id: deliveryZoneId }),
			...(deliveryZoneName && { delivery_zone_name: deliveryZoneName }),
			...(deliveryInput.scheduled_delivery_date !== undefined && {
				scheduled_delivery_date: deliveryInput.scheduled_delivery_date,
			}),
			...(deliveryInput.scheduled_delivery_day !== undefined && {
				scheduled_delivery_day: deliveryInput.scheduled_delivery_day,
			}),
		});
		if (!updated) throw new Error("ORDER-NOT-FOUND");
		return updated;
	},
	cancelByCustomer: async (id: string, userId: string) => {
		if (!isValidObjectId(id)) throw new Error("ORDER-NOT-FOUND");
		const order = await orderServices.getById(id);
		if (!order) throw new Error("ORDER-NOT-FOUND");
		const ownerId = typeof order.user_id === "object" && "_id" in order.user_id
			? String(order.user_id._id)
			: String(order.user_id);
		if (ownerId !== userId) throw new Error("ORDER-FORBIDDEN");
		if (![ORDER_STATUS.PENDING, ORDER_STATUS.PAID, ORDER_STATUS.PREPARING, ORDER_STATUS.SCHEDULED].includes(order.status)) {
			throw new Error("CANNOT-CANCEL-ORDER");
		}
		const updated = await orderServices.changeStatus(
			id,
			order.status,
			ORDER_STATUS.CANCELLED,
			userId,
			order.payment_status ?? PAYMENT_STATUS.PENDING,
		);
		if (!updated) throw new Error("INVALID-TRANSITION");
		await Promise.all(
			reservedQuantities(updated).map(([productId, quantity]) => productServices.releaseStock(productId, quantity)),
		);
		if (updated.coupon) await couponServices.release(updated.coupon);
		return updated;
	},
	// 52 - endpoint/payment: an admin reviews the payment of a pending order.
	reviewPayment: async (id: string, status: PAYMENT_STATUS, adminId: string, reason?: string) => {
		if (!isValidObjectId(id)) throw new Error("ORDER-NOT-FOUND");
		const order = await orderServices.getById(id);
		if (!order) throw new Error("ORDER-NOT-FOUND");
		const current = order.payment_status ?? PAYMENT_STATUS.PENDING;
		if (order.status !== ORDER_STATUS.PENDING || !PAYMENT_TRANSITIONS[current].includes(status)) {
			throw new Error("INVALID-PAYMENT-TRANSITION");
		}
		const updated = await orderServices.changePaymentStatus(id, current, status, adminId, reason);
		// Someone else reviewed it in the meantime.
		if (!updated) throw new Error("INVALID-PAYMENT-TRANSITION");
		const event =
			status === PAYMENT_STATUS.APPROVED
				? NOTIFICATION_EVENT.PAYMENT_APPROVED
				: status === PAYMENT_STATUS.REJECTED
					? NOTIFICATION_EVENT.PAYMENT_REJECTED
					: null;
		if (event) {
			void notificationEventService
				.emit({
					userId: String(updated.user_id),
					event,
					data: { orderId: String(updated._id), paymentStatus: status, reason: reason ?? null },
					dedupeKey: `order:${String(updated._id)}:payment:${status}`,
				})
				.catch((error) => console.error("Error al crear notificación de revisión de pago", error));
		}
		return updated;
	},
	listMine: async (userId: string) => {
		return await orderServices.listByUser(userId);
	},
	list: async () => {
		return await orderServices.list();
	},
	getById: async (id: string, userId: string, role: USER_ROLE) => {
		if (!isValidObjectId(id)) throw new Error("ORDER-NOT-FOUND");
		const order = await orderServices.getById(id);
		if (!order) throw new Error("ORDER-NOT-FOUND");

		const ownerId =
			typeof order.user_id === "object" && "_id" in order.user_id
				? String(order.user_id._id)
				: String(order.user_id);
		if (!ADMIN_ROLES.includes(role) && ownerId !== userId) {
			throw new Error("ORDER-FORBIDDEN");
		}
		return order;
	},
	getTracking: async (id: string, userId: string, role: USER_ROLE) => {
		if (!isValidObjectId(id)) throw new Error("ORDER-NOT-FOUND");
		const order = await orderServices.getById(id);
		if (!order) throw new Error("ORDER-NOT-FOUND");

		const ownerId =
			typeof order.user_id === "object" && "_id" in order.user_id
				? String(order.user_id._id)
				: String(order.user_id);
		if (!ADMIN_ROLES.includes(role) && ownerId !== userId) {
			throw new Error("ORDER-FORBIDDEN");
		}

		return {
			status: order.status,
			scheduled_delivery_date: order.scheduled_delivery_date ?? null,
			scheduled_delivery_day: order.scheduled_delivery_day ?? null,
			delivery_address: order.delivery_address ?? null,
			delivery_zone: order.delivery_zone_name
				? { id: order.delivery_zone_id ? String(order.delivery_zone_id) : null, name: order.delivery_zone_name }
				: null,
		};
	},
};
