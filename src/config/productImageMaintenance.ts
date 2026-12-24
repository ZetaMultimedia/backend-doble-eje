import { getProductImageFolder } from "./cloudinary.js";

const DEFAULT_GRACE_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 100;

function positiveEnvNumber(name: string, fallback: number) {
	const value = Number(process.env[name]);
	return Number.isFinite(value) && value > 0 ? value : fallback;
}

export const productImageMaintenanceConfig = {
	folder: getProductImageFolder(),
	graceMs: positiveEnvNumber("PRODUCT_IMAGE_MAINTENANCE_GRACE_MS", DEFAULT_GRACE_MS),
	batchSize: Math.floor(positiveEnvNumber("PRODUCT_IMAGE_MAINTENANCE_BATCH_SIZE", DEFAULT_BATCH_SIZE)),
	enabled: process.env.PRODUCT_IMAGE_MAINTENANCE_ENABLED === "true",
	deleteEnabled: process.env.PRODUCT_IMAGE_MAINTENANCE_DELETE_ENABLED === "true",
};
