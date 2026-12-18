import { v2 as cloudinary } from "cloudinary";
import dotenv from "dotenv";

dotenv.config();

type AppEnvironment = "development" | "staging" | "production";

const DEFAULT_RECEIPTS_FOLDER = "doble-eje/receipts";
const DEFAULT_RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_RECEIPT_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

const RECEIPT_FOLDERS: Record<AppEnvironment, string> = {
  development: `${DEFAULT_RECEIPTS_FOLDER}/development`,
  staging: `${DEFAULT_RECEIPTS_FOLDER}/staging`,
  production: `${DEFAULT_RECEIPTS_FOLDER}/production`,
};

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

cloudinary.config({
  cloud_name: readEnv("CLOUDINARY_CLOUD_NAME"),
  api_key: readEnv("CLOUDINARY_API_KEY"),
  api_secret: readEnv("CLOUDINARY_API_SECRET"),
});

export const receiptUploadConfig = {
  folder: readEnv("CLOUDINARY_RECEIPTS_FOLDER") ?? RECEIPT_FOLDERS[environment],
  maxBytes: receiptMaxBytes,
  maxMb: Math.round((receiptMaxBytes / (1024 * 1024)) * 100) / 100,
  mimeTypes: readMimeTypes(readEnv("CLOUDINARY_RECEIPT_MIME_TYPES")),
} as const;

export { cloudinary, environment };
