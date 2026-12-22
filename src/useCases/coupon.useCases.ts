import { isValidObjectId } from "mongoose";
import { Cupon } from "../models/coupon.model.js";
import { ProductModel } from "../models/product.model.js";
import { couponServices } from "../services/coupon.service.js";
import { CartLine, discountFor, KitLine, priceCart } from "../utils/couponPricing.js";
import { NOTIFICATION_EVENT } from "../models/notification.model.js";
import { notificationEventService } from "../services/notificationEvent.service.js";
import { authUseCases } from "./auth.useCases.js";

type CouponInput = Partial<
	Omit<Cupon, "usedCount" | "createdAt" | "updatedAt" | "productIds" | "categoryIds" | "subcategoryIds" | "userId"> & {
		productIds: string[];
		categoryIds: string[];
		subcategoryIds: string[];
		userId: string | null;
	}
>;

const round2 = (n: number) => Math.round(n * 100) / 100;

// Reglas que dependen de más de un campo. Se revisan sobre el cupón ya
// combinado, así también valen para PATCH parciales.
function assertConsistent(c: { discountType: string; value: number; startsAt?: Date | null; expiration: Date }) {
	if (!(c.value > 0)) throw new Error("COUPON-INVALID-VALUE");
	if (c.discountType === "percentage" && c.value > 100) throw new Error("COUPON-INVALID-VALUE");
	if (c.startsAt && c.startsAt >= c.expiration) throw new Error("COUPON-INVALID-DATES");
}

function mapMongoError(error: unknown): never {
	if ((error as { code?: number })?.code === 11000) throw new Error("COUPON-CODE-TAKEN");
	throw error;
}

interface RequestedLine {
	product_id: string;
	quantity: number;
}

export interface ValidateInput {
	code: string;
	userId: string;
	items: RequestedLine[];
	kits?: { quantity: number; components: RequestedLine[] }[];
}

function emitCouponReleased(
	coupon: Pick<Cupon, "userId" | "name" | "expiration"> & { _id: unknown },
) {
	if (!coupon.userId) return;
	void notificationEventService
		.emit({
			userId: String(coupon.userId),
			event: NOTIFICATION_EVENT.COUPON_RELEASED,
			data: {
				couponCode: coupon.name,
				expiration: coupon.expiration.toISOString(),
			},
			dedupeKey: `coupon:${String(coupon._id)}:released`,
		})
		.catch((error) => console.error("Error al crear notificación de cupón", error));
}

export const couponUseCases = {
	list: async (page: number, limit: number) => {
		const { items, total } = await couponServices.list(page, limit);
		return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
	},

	getById: async (id: string) => {
		if (!isValidObjectId(id)) throw new Error("COUPON-NOT-FOUND");
		const coupon = await couponServices.findById(id);
		if (!coupon) throw new Error("COUPON-NOT-FOUND");
		return coupon;
	},

	create: async (input: CouponInput & Pick<Cupon, "name" | "value" | "expiration">) => {
		const draft = { discountType: "percentage" as const, ...input };
		assertConsistent(draft);
		try {
			const created = await couponServices.create({
				discountType: draft.discountType,
				name: draft.name,
				description: draft.description,
				value: draft.value,
				startsAt: draft.startsAt ?? null,
				expiration: draft.expiration,
				active: draft.active ?? true,
				uses: draft.uses ?? 1,
				minAmount: draft.minAmount ?? null,
				appliesTo: draft.appliesTo ?? "components",
				productIds: (draft.productIds ?? []) as never,
				categoryIds: (draft.categoryIds ?? []) as never,
				subcategoryIds: (draft.subcategoryIds ?? []) as never,
				userId: (draft.userId ?? null) as never,
			});
			if (created.active) emitCouponReleased(created);
			return created;
		} catch (error) {
			return mapMongoError(error);
		}
	},

	update: async (id: string, input: CouponInput) => {
		const current = await couponUseCases.getById(id);
		assertConsistent({
			discountType: input.discountType ?? current.discountType,
			value: input.value ?? current.value,
			startsAt: input.startsAt === undefined ? current.startsAt : input.startsAt,
			expiration: input.expiration ?? current.expiration,
		});
		try {
			const updated = await couponServices.update(id, input as never);
			if (!updated) throw new Error("COUPON-NOT-FOUND");
			if (!current.active && updated.active) emitCouponReleased(updated);
			return updated;
		} catch (error) {
			if (error instanceof Error && error.message === "COUPON-NOT-FOUND") throw error;
			return mapMongoError(error);
		}
	},

	delete: async (id: string, password: string, requesterId: string) => {
		if (!isValidObjectId(id)) throw new Error("COUPON-NOT-FOUND");
		await authUseCases.verifyCurrentPassword(requesterId, password);
		const coupon = await couponServices.findById(id);
		if (!coupon) throw new Error("COUPON-NOT-FOUND");
		const orderCount = await couponServices.countOrders(coupon.name);
		if (orderCount > 0) {
			await couponServices.markPendingDeletion(id, requesterId, `Tiene ${orderCount} pedido(s) asociado(s)`);
			return { deferred: true };
		}
		await couponServices.delete(id);
		return { deferred: false };
	},

	// Calcula el descuento con los precios actuales de la base: nunca confía
	// en los importes que arma el frontend. Lo usan el carrito y, al crear el
	// pedido, endpoint/orders (mismos números en ambos lados).
	validate: async ({ code, userId, items, kits = [] }: ValidateInput) => {
		const coupon = await couponServices.findByCode(code);
		// Un cupón de otro cliente se informa como inexistente para no revelarlo.
		if (!coupon || (coupon.userId && String(coupon.userId) !== userId)) {
			throw new Error("COUPON-NOT-FOUND");
		}
		const now = new Date();
		if (!coupon.active) throw new Error("COUPON-INACTIVE");
		if (coupon.startsAt && coupon.startsAt > now) throw new Error("COUPON-NOT-STARTED");
		if (coupon.expiration < now) throw new Error("COUPON-EXPIRED");
		if (coupon.uses !== false && coupon.usedCount >= coupon.uses) throw new Error("COUPON-EXHAUSTED");

		const ids = [...items, ...kits.flatMap((kit) => kit.components)].map((line) => line.product_id);
		const products = await ProductModel.find({ _id: { $in: ids }, active: true });
		const byId = new Map(products.map((p) => [String(p._id), p]));
		const toLines = (lines: RequestedLine[]): CartLine[] =>
			lines.flatMap((line) => {
				const product = byId.get(line.product_id);
				if (!product) return [];
				const priced = {
					id: String(product._id),
					categoryId: String(product.category_id),
					subcategoryId: product.subcategory_id ? String(product.subcategory_id) : undefined,
					price: product.price,
				};
				return [{ product: priced, quantity: line.quantity }];
			});
		const kitLines: KitLine[] = kits.map((kit) => ({ quantity: kit.quantity, components: toLines(kit.components) }));

		const rule = {
			discountType: coupon.discountType,
			value: coupon.value,
			appliesTo: coupon.appliesTo ?? "components",
			productIds: coupon.productIds.map(String),
			categoryIds: coupon.categoryIds.map(String),
			subcategoryIds: (coupon.subcategoryIds ?? []).map(String),
		};
		const { subtotal, eligible } = priceCart(rule, toLines(items), kitLines);
		if (coupon.minAmount && subtotal < coupon.minAmount) throw new Error("COUPON-MIN-AMOUNT");
		if (eligible === 0) throw new Error("COUPON-NOT-APPLICABLE");

		const discount = discountFor(rule, eligible);
		return {
			code: coupon.name,
			discountType: coupon.discountType,
			value: coupon.value,
			appliesTo: rule.appliesTo,
			subtotal,
			discount,
			total: round2(subtotal - discount),
		};
	},

	// Para el pago/pedido: se llama cuando el pedido queda confirmado.
	redeem: async (code: string) => {
		const coupon = await couponServices.redeem(code);
		if (!coupon) throw new Error("COUPON-EXHAUSTED");
		return coupon;
	},

	// Impacto del cupón en los pedidos, separado por efectivo y transferencia.
	// Los pedidos cancelados cuentan como pedidos pero no suman ingresos.
	impact: async (id: string) => {
		const coupon = await couponUseCases.getById(id);
		const rows = await couponServices.ordersByPayment(coupon.name);
		const empty = () => ({ orders: 0, paidOrders: 0, cancelledOrders: 0, revenue: 0 });
		const byMethod = { CASH: empty(), DIRECT_WIRE: empty() };
		for (const row of rows) {
			const bucket = byMethod[row._id.method];
			bucket.orders += row.orders;
			if (row._id.status === "PAID") bucket.paidOrders += row.orders;
			if (row._id.status === "CANCELLED") bucket.cancelledOrders += row.orders;
			else bucket.revenue = round2(bucket.revenue + row.revenue);
		}
		return { code: coupon.name, usedCount: coupon.usedCount, ...byMethod };
	},
};
