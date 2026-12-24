import { v2 as cloudinary } from "cloudinary";

type AppEnvironment = "development" | "staging" | "production";

const DEFAULT_RECEIPTS_FOLDER = "doble-eje";
const DEFAULT_RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_RECEIPT_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const DEFAULT_INQUIRY_ATTACHMENT_MAX_FILES = 2;
const DEFAULT_INQUIRY_ATTACHMENT_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "image/webp",
];
const DEFAULT_PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_PRODUCT_IMAGE_MAX_FILES = 8;
const DEFAULT_PRODUCT_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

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
const inquiryAttachmentMaxBytes = readPositiveInt(
  readEnv("CLOUDINARY_CONTACT_MAX_BYTES"),
  DEFAULT_RECEIPT_MAX_BYTES,
);
const inquiryAttachmentMaxFiles = readPositiveInt(
  readEnv("CLOUDINARY_CONTACT_MAX_FILES"),
  DEFAULT_INQUIRY_ATTACHMENT_MAX_FILES,
);
const boundedInquiryAttachmentMaxFiles = Math.min(
  inquiryAttachmentMaxFiles,
  DEFAULT_INQUIRY_ATTACHMENT_MAX_FILES,
);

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

function getInquiryAttachmentFolder(): string {
  const explicit = readEnv("CLOUDINARY_CONTACT_FOLDER");
  if (explicit) return explicit.replace(/\/+$/, "");
  return `${DEFAULT_RECEIPTS_FOLDER}/${environment}/contact-inquiries`;
}

function getProductImageFolder(): string {
  const explicit = readEnv("CLOUDINARY_PRODUCT_IMAGES_FOLDER");
  if (explicit) return explicit.replace(/\/+$/, "");
  return `doble-eje/${environment}/product-images`;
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

export const inquiryAttachmentUploadConfig = {
  folder: getInquiryAttachmentFolder(),
  maxBytes: inquiryAttachmentMaxBytes,
  maxMb: Math.round((inquiryAttachmentMaxBytes / (1024 * 1024)) * 100) / 100,
  maxFiles: boundedInquiryAttachmentMaxFiles,
  mimeTypes: readMimeTypes(
    readEnv("CLOUDINARY_CONTACT_MIME_TYPES") ?? DEFAULT_INQUIRY_ATTACHMENT_MIME_TYPES.join(","),
  ),
} as const;

export const productImageUploadConfig = {
  folder: getProductImageFolder(),
  maxBytes: readPositiveInt(readEnv("CLOUDINARY_PRODUCT_IMAGE_MAX_BYTES"), DEFAULT_PRODUCT_IMAGE_MAX_BYTES),
  maxFiles: Math.min(
    readPositiveInt(readEnv("CLOUDINARY_PRODUCT_IMAGE_MAX_FILES"), DEFAULT_PRODUCT_IMAGE_MAX_FILES),
    DEFAULT_PRODUCT_IMAGE_MAX_FILES,
  ),
  mimeTypes: (() => {
    const configured = readMimeTypes(
      readEnv("CLOUDINARY_PRODUCT_IMAGE_MIME_TYPES") ?? DEFAULT_PRODUCT_IMAGE_MIME_TYPES.join(","),
    ).filter((mime) => DEFAULT_PRODUCT_IMAGE_MIME_TYPES.includes(mime));
    return configured.length > 0 ? configured : [...DEFAULT_PRODUCT_IMAGE_MIME_TYPES];
  })(),
} as const;

export { cloudinary, environment, getInquiryAttachmentFolder, getProductImageFolder, getReceiptFolder };
