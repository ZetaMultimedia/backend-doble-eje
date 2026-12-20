import { v2 as cloudinary } from "cloudinary";
import dotenv from "dotenv";

dotenv.config();

type AppEnvironment = "development" | "staging" | "production";

const DEFAULT_RECEIPTS_FOLDER = "doble-eje";
const DEFAULT_RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_RECEIPT_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function appEnvironment(): AppEnvironment {
  const value = process.env.NODE_ENV?.trim().toLowerCase();
  return value === "staging" || value === "production" ? value : "development";
}

function readEnv(name: string) {
  return process.env[name]?.trim() || undefined;
}

function readPositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function readMimeTypes(value: string | undefined) {
  const types = (value ?? "")
    .split(",")
    .map((type) => type.trim().toLowerCase())
    .filter(Boolean);
  return types.length > 0 ? [...new Set(types)] : [...DEFAULT_RECEIPT_MIME_TYPES];
}

const environment = appEnvironment();
const receiptMaxBytes = readPositiveInt(readEnv("CLOUDINARY_RECEIPT_MAX_BYTES"), DEFAULT_RECEIPT_MAX_BYTES);

function getReceiptFolder(): string {
  const explicit = readEnv("CLOUDINARY_RECEIPTS_FOLDER");
  if (explicit) return explicit.replace(/\/+$/, "");
  const legacy = readEnv("CLOUDINARY_ENV_FOLDER");
  const rawEnvironment =
    legacy ??
    process.env.NODE_ENV?.trim() ??
    "development";
  const environmentName =
    rawEnvironment.toLowerCase().replace(/[^a-z0-9_-]/g, "") ||
    "development";
  return `${DEFAULT_RECEIPTS_FOLDER}/${environmentName}/payment-receipts`;
}

cloudinary.config({
  cloud_name: readEnv("CLOUDINARY_CLOUD_NAME"),
  api_key: readEnv("CLOUDINARY_API_KEY"),
  api_secret: readEnv("CLOUDINARY_API_SECRET"),
});

export const receiptUploadConfig = {
  folder: getReceiptFolder(),
  maxBytes: receiptMaxBytes,
  maxMb: Math.round((receiptMaxBytes / (1024 * 1024)) * 100) / 100,
  mimeTypes: readMimeTypes(readEnv("CLOUDINARY_RECEIPT_MIME_TYPES")),
} as const;

export { cloudinary, environment, getReceiptFolder };
