import { CategoryModel } from "../models/category.model.js";
import { ProductModel } from "../models/product.model.js";
import { ZoneModel } from "../models/zone.model.js";

const MAX_PRODUCTS = 60;
const MAX_CATEGORIES = 60;
const MAX_ZONES = 40;
const MAX_CONTEXT_CHARS = 6000;
const MAX_DESCRIPTION_CHARS = 80;

const DAY_NAMES = [
	"domingo",
	"lunes",
	"martes",
	"miércoles",
	"jueves",
	"viernes",
	"sábado",
];

type ProductLean = {
	name: string;
	description?: string;
	price: number;
	currency: string;
	stock: number;
	category_id?: { name?: string } | string | null;
};

type CategoryLean = { name: string };
type ZoneLean = { name: string; deliveryDays?: number[] };

function trimText(value: unknown, max: number): string {
	if (typeof value !== "string") return "";
	const clean = value.replace(/\s+/g, " ").trim();
	if (clean.length <= max) return clean;
	return `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function formatAmount(value: number): string {
	const amount = Number.isFinite(value) ? value : 0;
	const sign = amount < 0 ? "-" : "";
	const raw = String(Math.abs(amount));
	const [integerPart = "0", decimalPart] = raw.split(".");
	const grouped = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
	return `${sign}${grouped}${decimalPart ? `,${decimalPart}` : ""}`;
}

function formatPrice(price: number, currency: string): string {
	const safeCurrency = currency === "USD" ? "USD" : "ARS";
	return `$${formatAmount(price)} ${safeCurrency}`;
}

function formatDays(days: number[] | undefined): string {
	if (!Array.isArray(days) || days.length === 0) return "sin días informados";
	const names = days
		.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6)
		.map((d) => DAY_NAMES[d])
		.filter((name): name is string => Boolean(name));
	return names.length > 0 ? names.join(", ") : "sin días informados";
}

function categoryName(category: ProductLean["category_id"]): string {
	if (category && typeof category === "object" && "name" in category) {
		return trimText(category.name, 40);
	}
	return "";
}

function formatProduct(product: ProductLean): string {
	const name = trimText(product.name, 60) || "Producto";
	const description = trimText(product.description, MAX_DESCRIPTION_CHARS);
	const category = categoryName(product.category_id);
	const parts = [
		`- ${name}`,
		`precio: ${formatPrice(product.price, product.currency)}`,
		`stock: ${Number.isFinite(product.stock) ? product.stock : 0}`,
	];
	if (category) parts.push(`categoría: ${category}`);
	if (description) parts.push(`descripción: ${description}`);
	return parts.join(" | ");
}

function formatCategory(category: CategoryLean): string {
	return `- ${trimText(category.name, 60)}`;
}

function formatZone(zone: ZoneLean): string {
	const name = trimText(zone.name, 60) || "Zona";
	return `- ${name} | días de entrega: ${formatDays(zone.deliveryDays)}`;
}

function capSection(title: string, lines: string[], missing: string): string {
	if (lines.length === 0) return `${title}:\n- ${missing}`;
	return `${title}:\n${lines.join("\n")}`;
}

export async function buildChatbotContext(): Promise<string> {
	const [products, categories, zones] = await Promise.all([
		ProductModel.find({ active: true })
			.select("name description price currency stock category_id")
			.populate("category_id", "name")
			.sort({ createdAt: -1 })
			.limit(MAX_PRODUCTS)
			.lean<ProductLean[]>(),
		CategoryModel.find({ isActive: true })
			.select("name")
			.sort({ name: 1 })
			.limit(MAX_CATEGORIES)
			.lean<CategoryLean[]>(),
		ZoneModel.find({ active: true })
			.select("name deliveryDays")
			.sort({ name: 1 })
			.limit(MAX_ZONES)
			.lean<ZoneLean[]>(),
	]);

	const productLines = products.map(formatProduct);
	const categoryLines = categories.map(formatCategory);
	const zoneLines = zones.map(formatZone);

	const sections = [
		capSection("Productos activos (datos confirmados)", productLines, "No hay productos activos para mostrar."),
		capSection("Categorías activas", categoryLines, "No hay categorías activas para mostrar."),
		capSection("Zonas de entrega activas y días", zoneLines, "No hay zonas de entrega activas para mostrar."),
		"Notas: no hay tarifas ni plazos de envío registrados en el sistema.",
	];

	let context = sections.join("\n\n");
	if (context.length > MAX_CONTEXT_CHARS) {
		context = `${context.slice(0, MAX_CONTEXT_CHARS - 1).trimEnd()}…`;
	}
	return context;
}
