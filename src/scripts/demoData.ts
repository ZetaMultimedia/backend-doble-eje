import "dotenv/config";

import { Types } from "mongoose";
import { connectDB } from "../config/connectDb.js";
import { CategoryModel } from "../models/category.model.js";
import { CouponModel } from "../models/coupon.model.js";
import { DeliveryLocationModel } from "../models/destination.models.js";
import { CURRENCY, ProductModel } from "../models/product.model.js";
import { ORDER_STATUS, OrderModel, PAYMENT_METHOD, PAYMENT_STATUS } from "../models/order.model.js";
import { USER_ROLE, UserModel } from "../models/user.model.js";
import { ZoneModel } from "../models/zone.model.js";
import { hashPassword } from "../useCases/auth.useCases.js";

const DEMO_PREFIX = "[DEMO]";
const DEMO_EMAIL_DOMAIN = "demo.invalid";

function assertDemoWriteAllowed(action: "seed" | "reset") {
	if (process.env.NODE_ENV === "production") {
		throw new Error("Demo data actions are disabled in production.");
	}
	if (process.env.SEED_DEMO_DATA !== "true") {
		throw new Error("Set SEED_DEMO_DATA=true to use demo data actions.");
	}
	if (action === "reset" && process.env.RESET_DEMO_DATA !== "true") {
		throw new Error("Set RESET_DEMO_DATA=true to reset demo data.");
	}
}

function demoEmail(key: string) {
	return `demo-${key}@${DEMO_EMAIL_DOMAIN}`;
}

async function user(key: string, role: USER_ROLE, firstName: string, lastName: string) {
	const email = demoEmail(key);
	const passwordHash = await hashPassword("DemoData-Only-Change-Me");
	return UserModel.findOneAndUpdate(
		{ email },
		{
			$set: { firstName, lastName, role, isActive: true, emailVerified: true },
			$setOnInsert: { passwordHash },
		},
		{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
	);
}

async function category(name: string, description: string) {
	return CategoryModel.findOneAndUpdate(
		{ name },
		{ $set: { description, isActive: true, pendingDeletion: false } },
		{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
	);
}

async function product(
	name: string,
	categoryId: Types.ObjectId,
	createdById: Types.ObjectId,
	changes: { price: number; stock: number; featured: boolean; active: boolean; hidden: boolean },
) {
	return ProductModel.findOneAndUpdate(
		{ name },
		{
			$set: {
				description: `${DEMO_PREFIX} Producto para revisar catálogo, métricas y pedidos.`,
				category_id: categoryId,
				createdBy_id: createdById,
				currency: CURRENCY.ARS,
				images: [],
				pendingDeletion: false,
				...changes,
			},
		},
		{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
	);
}

async function zone(name: string, color: string) {
	return ZoneModel.findOneAndUpdate(
		{ name },
		{
			$set: {
				description: `${DEMO_PREFIX} Zona para revisión de distribución.`,
				area: {
					type: "Polygon",
					coordinates: [[[-65.3, -26.9], [-65.1, -26.9], [-65.1, -26.7], [-65.3, -26.7], [-65.3, -26.9]]],
				},
				deliveryDays: [1, 3, 5],
				color,
				active: true,
				areaKm2: 400,
				pendingDeletion: false,
			},
		},
		{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
	);
}

async function order(
	key: string,
	userId: Types.ObjectId,
	zoneId: Types.ObjectId | null,
	product: { _id: Types.ObjectId; name: string; price: number },
	status: ORDER_STATUS,
	paymentStatus: PAYMENT_STATUS,
	deliveryAddress: string,
	totalMultiplier: number,
	coupon?: string,
	discount = 0,
) {
	const quantity = totalMultiplier;
	const total = product.price * quantity;
	const item = {
		product_id: product._id,
		name: product.name,
		unit_price: product.price,
		quantity,
		subtotal: total,
	};
	return OrderModel.findOneAndUpdate(
		{ user_id: userId, customer_name: `${DEMO_PREFIX} ${key}` },
		{
			$set: {
				items: [item],
				delivery_address: deliveryAddress,
				delivery_zone_id: zoneId,
				delivery_zone_name: "Demo Centro",
				scheduled_delivery_date: new Date(Date.now() + 3 * 86_400_000),
				scheduled_delivery_day: 3,
				subtotal: total,
				discount,
				total,
				currency: CURRENCY.ARS,
				coupon,
				status,
				payment_method: PAYMENT_METHOD.DIRECT_WIRE,
				payment_status: paymentStatus,
				source: "MANUAL",
				customer_name: `${DEMO_PREFIX} ${key}`,
			},
		},
		{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
	);
}

async function deliveryLocation(orderId: Types.ObjectId, userId: Types.ObjectId, address: string, coordinates: number[]) {
	return DeliveryLocationModel.collection.updateOne(
		{ order: orderId },
		{ $set: { user: userId, address, location: { type: "Point", coordinates } } },
		{ upsert: true },
	);
}

async function seed() {
	assertDemoWriteAllowed("seed");
	const [client, driver, contractor, admin] = await Promise.all([
		user("client", USER_ROLE.CLIENT, "Demo", "Cliente"),
		user("driver", USER_ROLE.DRIVER, "Demo", "Chofer"),
		user("contractor", USER_ROLE.CONTRACTOR, "Demo", "Contratista"),
		user("admin", USER_ROLE.ADMIN, "Demo", "Administrador"),
	]);
	const categoryRecord = await category(`${DEMO_PREFIX} Herramientas`, "Datos de prueba para revisión administrativa.");
	const [featured, regular, hidden] = await Promise.all([
		product(`${DEMO_PREFIX} Taladro destacado`, categoryRecord!._id, admin!._id, {
			price: 12500,
			stock: 18,
			featured: true,
			active: true,
			hidden: false,
		}),
		product(`${DEMO_PREFIX} Juego de puntas`, categoryRecord!._id, admin!._id, {
			price: 4200,
			stock: 35,
			featured: false,
			active: true,
			hidden: false,
		}),
		product(`${DEMO_PREFIX} Producto oculto`, categoryRecord!._id, admin!._id, {
			price: 3000,
			stock: 5,
			featured: false,
			active: true,
			hidden: true,
		}),
	]);
	const deliveryZone = await zone("Demo Centro", "#c8101c");
	const couponName = `${DEMO_PREFIX} VERANO`;
	await CouponModel.findOneAndUpdate(
		{ name: couponName },
		{
			$set: {
				description: `${DEMO_PREFIX} Cupón para revisar métricas.`,
				discountType: "percentage",
				value: 10,
				expiration: new Date(Date.now() + 30 * 86_400_000),
				active: true,
				uses: false,
				usedCount: 1,
				minAmount: 0,
				productIds: [],
				categoryIds: [categoryRecord!._id],
				subcategoryIds: [],
				appliesTo: "components",
				pendingDeletion: false,
			},
		},
		{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
	);
	const orders = await Promise.all([
		order("PAID", client!._id, deliveryZone!._id, featured!, ORDER_STATUS.PAID, PAYMENT_STATUS.APPROVED, "Demo 100", 4, couponName, 5000),
		order("PENDING", client!._id, deliveryZone!._id, regular!, ORDER_STATUS.PENDING, PAYMENT_STATUS.PENDING, "Demo 200", 1),
		order("SCHEDULED", client!._id, deliveryZone!._id, featured!, ORDER_STATUS.SCHEDULED, PAYMENT_STATUS.APPROVED, "Demo 300", 2),
		order("IN-DISTRIBUTION", client!._id, deliveryZone!._id, regular!, ORDER_STATUS.IN_DISTRIBUTION, PAYMENT_STATUS.APPROVED, "Demo 400", 3),
		order("DELIVERED", client!._id, deliveryZone!._id, featured!, ORDER_STATUS.DELIVERED, PAYMENT_STATUS.APPROVED, "Demo 500", 1),
		order("CANCELLED", client!._id, deliveryZone!._id, hidden!, ORDER_STATUS.CANCELLED, PAYMENT_STATUS.CANCELLED, "Demo 600", 1),
		order("UNASSIGNED", client!._id, null, regular!, ORDER_STATUS.PAID, PAYMENT_STATUS.APPROVED, "Demo sin zona", 2),
	]);
	await Promise.all(
		orders
			.filter((record) => record.delivery_zone_id)
			.map((record, index) =>
				deliveryLocation(record!._id, client!._id, `Demo ${index + 100}`, [-65.2 + index / 1000, -26.8]),
			),
	);
	console.log("Demo fixtures seeded: users=4 categories=1 products=3 zones=1 coupons=1 orders=7");
}

async function reset() {
	assertDemoWriteAllowed("reset");
	const demoUsers = await UserModel.find({ email: { $regex: `^demo-.*@${DEMO_EMAIL_DOMAIN.replace(".", "\\.")}$` } }).select("_id");
	const userIds = demoUsers.map((record) => record._id);
	const demoOrders = await OrderModel.find({ user_id: { $in: userIds } }).select("_id");
	const orderIds = demoOrders.map((record) => record._id);
	const [orders, deliveryLocations, products, categories, zones, coupons, users] = await Promise.all([
		OrderModel.deleteMany({ user_id: { $in: userIds } }),
		DeliveryLocationModel.collection.deleteMany({ order: { $in: orderIds } }),
		ProductModel.deleteMany({ name: { $regex: `^${DEMO_PREFIX.replace("[", "\\[").replace("]", "\\]")}` } }),
		CategoryModel.deleteMany({ name: { $regex: `^${DEMO_PREFIX.replace("[", "\\[").replace("]", "\\]")}` } }),
		ZoneModel.deleteMany({ name: "Demo Centro" }),
		CouponModel.deleteMany({ name: `${DEMO_PREFIX} VERANO` }),
		UserModel.deleteMany({ _id: { $in: userIds } }),
	]);
	console.log(`Demo fixtures reset: users=${users.deletedCount} categories=${categories.deletedCount} products=${products.deletedCount} zones=${zones.deletedCount} coupons=${coupons.deletedCount} shipping=${deliveryLocations.deletedCount} orders=${orders.deletedCount}`);
}

async function summary() {
	const [users, products, categories, zones, coupons, orders] = await Promise.all([
		UserModel.countDocuments({ email: { $regex: `^demo-.*@${DEMO_EMAIL_DOMAIN.replace(".", "\\.")}$` } }),
		ProductModel.countDocuments({ name: { $regex: `^${DEMO_PREFIX.replace("[", "\\[").replace("]", "\\]")}` } }),
		CategoryModel.countDocuments({ name: { $regex: `^${DEMO_PREFIX.replace("[", "\\[").replace("]", "\\]")}` } }),
		ZoneModel.countDocuments({ name: "Demo Centro" }),
		CouponModel.countDocuments({ name: `${DEMO_PREFIX} VERANO` }),
		OrderModel.countDocuments({ customer_name: { $regex: `^${DEMO_PREFIX.replace("[", "\\[").replace("]", "\\]")}` } }),
	]);
	console.log(`Demo fixture summary: users=${users} categories=${categories} products=${products} zones=${zones} coupons=${coupons} orders=${orders}`);
}

async function main() {
	await connectDB();
	const action = process.argv[2] ?? "summary";
	if (action === "seed") await seed();
	else if (action === "reset") await reset();
	else if (action === "summary") await summary();
	else throw new Error("Use one of: seed, summary, reset.");
}

main()
	.catch((error) => {
		console.error("Demo fixture action failed", error);
		process.exitCode = 1;
	})
	.finally(async () => {
		const mongoose = await import("mongoose");
		await mongoose.default.disconnect();
	});
