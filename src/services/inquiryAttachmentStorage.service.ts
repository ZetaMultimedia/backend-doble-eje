import { randomUUID } from "node:crypto";
import type { UploadApiResponse } from "cloudinary";
import { cloudinary, inquiryAttachmentUploadConfig, isCloudinaryConfigured } from "../config/cloudinary.js";
import type {
  InquiryAttachmentResourceType,
  ValidatedInquiryAttachmentFile,
} from "../utils/inquiryAttachmentFile.js";

interface StoredInquiryAttachment {
  displayName: string;
  bytes: number;
  mimeType: string;
  publicId: string;
  resourceType: InquiryAttachmentResourceType;
  format?: string;
}

interface InquiryAttachmentRef {
	publicId: string;
	resourceType: InquiryAttachmentResourceType;
	format?: string;
}

function uploadInquiryAttachment(
  file: ValidatedInquiryAttachmentFile,
): Promise<StoredInquiryAttachment> {
  const publicId = randomUUID();
  if (!isCloudinaryConfigured()) {
    return Promise.reject(new Error("INQUIRY-ATTACHMENT-STORAGE-NOT-CONFIGURED"));
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: inquiryAttachmentUploadConfig.folder,
        public_id: publicId,
        resource_type: file.resourceType,
        type: "authenticated",
        overwrite: false,
      },
      (error, result?: UploadApiResponse) => {
        if (error || !result) return reject(new Error("INQUIRY-ATTACHMENT-STORAGE-UNAVAILABLE"));
        resolve({
          displayName: file.displayName,
          bytes: file.size,
          mimeType: file.mimetype,
          publicId: result.public_id,
          resourceType: file.resourceType,
          format: result.format,
        });
      },
    );
    stream.end(file.buffer);
  });
}

async function removeInquiryAttachment(attachment: Pick<StoredInquiryAttachment, "publicId" | "resourceType">) {
  await cloudinary.uploader.destroy(attachment.publicId, {
    resource_type: attachment.resourceType,
    type: "authenticated",
    invalidate: true,
  });
}

async function fetchInquiryAttachment(attachment: InquiryAttachmentRef): Promise<Buffer> {
	const signedUrl = cloudinary.url(attachment.publicId, {
		resource_type: attachment.resourceType,
		type: "authenticated",
		sign_url: true,
		secure: true,
		...(attachment.resourceType === "image" && attachment.format
			? { format: attachment.format }
			: {}),
	});
	try {
		const response = await fetch(signedUrl, { signal: AbortSignal.timeout(10_000) });
		if (!response.ok) throw new Error(`Cloudinary answered ${response.status}`);
		return Buffer.from(await response.arrayBuffer());
	} catch {
		throw new Error("INQUIRY-ATTACHMENT-STORAGE-UNAVAILABLE");
	}
}

const inquiryAttachmentStorage = {
	upload: uploadInquiryAttachment,
	remove: removeInquiryAttachment,
	fetch: fetchInquiryAttachment,
};

export type { StoredInquiryAttachment };
export { fetchInquiryAttachment, inquiryAttachmentStorage, removeInquiryAttachment, uploadInquiryAttachment };
