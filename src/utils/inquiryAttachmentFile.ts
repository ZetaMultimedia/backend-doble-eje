import { inquiryAttachmentUploadConfig } from "../config/cloudinary.js";

type InquiryAttachmentResourceType = "image" | "raw";

interface UploadedInquiryAttachmentFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

interface ValidatedInquiryAttachmentFile extends UploadedInquiryAttachmentFile {
  resourceType: InquiryAttachmentResourceType;
  displayName: string;
}

function safeDisplayName(name: string): string {
  const baseName = name.replace(/\\/g, "/").split("/").pop() ?? "archivo";
  const cleaned = baseName.replace(/[^\p{L}\p{N}._ -]/gu, "").trim();
  return cleaned.slice(0, 120) || "archivo";
}

function validateInquiryAttachmentFile(
  file: UploadedInquiryAttachmentFile | undefined,
): ValidatedInquiryAttachmentFile {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length <= 0) {
    throw new Error("INQUIRY-ATTACHMENT-EMPTY");
  }
  const actualSize = file.buffer.length;
  if (actualSize > inquiryAttachmentUploadConfig.maxBytes) {
    throw new Error("INQUIRY-ATTACHMENT-TOO-LARGE");
  }
  if (!Number.isFinite(file.size) || file.size !== actualSize) {
    throw new Error("INQUIRY-ATTACHMENT-SIZE-MISMATCH");
  }

  const mimetype = file.mimetype.trim().toLowerCase();
  if (!inquiryAttachmentUploadConfig.mimeTypes.includes(mimetype)) {
    throw new Error("INQUIRY-ATTACHMENT-INVALID-TYPE");
  }

  return {
    ...file,
    size: actualSize,
    mimetype,
    resourceType: mimetype.startsWith("image/") ? "image" : "raw",
    displayName: safeDisplayName(file.originalname),
  };
}

function validateInquiryAttachmentFiles(
  files: UploadedInquiryAttachmentFile[] | undefined,
): ValidatedInquiryAttachmentFile[] {
  const attachments = files ?? [];
  if (attachments.length > inquiryAttachmentUploadConfig.maxFiles) {
    throw new Error("INQUIRY-ATTACHMENT-TOO-MANY");
  }
  return attachments.map(validateInquiryAttachmentFile);
}

export type {
  InquiryAttachmentResourceType,
  UploadedInquiryAttachmentFile,
  ValidatedInquiryAttachmentFile,
};
export { validateInquiryAttachmentFile, validateInquiryAttachmentFiles };
