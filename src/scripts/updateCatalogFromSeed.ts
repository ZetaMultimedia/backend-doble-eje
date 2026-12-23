import "dotenv/config";
import mongoose from "mongoose";
import catalog from "../data/catalog.seed.json" with { type: "json" };
import { connectDB } from "../config/connectDb.js";
import { ProductModel } from "../models/product.model.js";

type CatalogRow = {
	"Código": number;
	"Herramienta / descripción": string;
	Observaciones: string;
	URL_imagen?: string;
};

const rows = catalog as CatalogRow[];
const isDemo = (name: string) => name.startsWith("[DEMO]");

async function main() {
	const apply = process.argv.includes("--apply");
	await connectDB();
	const products = await ProductModel.find({ name: { $not: /^\[DEMO\]/ } })
		.sort({ createdAt: 1 })
		.select("_id name")
		.lean();

	if (products.length !== rows.length) {
		throw new Error(`Catalog count mismatch: seed=${rows.length}, loaded=${products.length}`);
	}

	const operations = rows.map((row, index) => {
		const name = row["Herramienta / descripción"]?.trim();
		const description = row.Observaciones?.trim();
		const imageUrl = row.URL_imagen?.trim();
		if (!name || !description || !imageUrl) {
			throw new Error(`Invalid catalog row at code=${row["Código"]}`);
		}
		if (name.length > 120 || description.length > 255) {
			throw new Error(`Catalog row exceeds product limits at code=${row["Código"]}`);
		}
		return {
			updateOne: {
				filter: { _id: products[index]!._id },
				update: {
					$set: {
						name,
						description,
						images: [{ url: imageUrl, public_id: `catalog-seed-${row["Código"]}` }],
					},
				},
			},
		};
	});

	if (!apply) {
		console.log(`Dry run: ${operations.length} catalog products ready for name/description/image replacement.`);
		return;
	}

	const result = await ProductModel.bulkWrite(operations, { ordered: true });
	console.log(`Catalog updated: matched=${result.matchedCount} modified=${result.modifiedCount}`);
}

main()
	.catch((error) => {
		console.error(error);
		process.exitCode = 1;
	})
	.finally(async () => {
		await mongoose.disconnect();
	});
