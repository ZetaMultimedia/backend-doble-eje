import { Writable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cloudinary, inquiryAttachmentUploadConfig } from "../src/config/cloudinary.js";
import {
  validateInquiryAttachmentFile,
  validateInquiryAttachmentFiles,
} from "../src/utils/inquiryAttachmentFile.js";
import { inquiryAttachmentStorage } from "../src/services/inquiryAttachmentStorage.service.js";

// Fake credentials: uploads are intercepted and never reach Cloudinary, but
// the storage refuses to upload when the credentials are missing.
cloudinary.config({ cloud_name: "demo-cloud", api_key: "123456789", api_secret: "fake-secret" });

const uploadStream = vi.spyOn(cloudinary.uploader, "upload_stream");
const destroy = vi.spyOn(cloudinary.uploader, "destroy");

function file(overrides: Partial<Parameters<typeof validateInquiryAttachmentFile>[0]> = {}) {
  return {
    buffer: Buffer.from("file"),
    mimetype: "application/pdf",
    originalname: "documento.pdf",
    size: 4,
    ...overrides,
  };
}

beforeEach(() => {
  uploadStream.mockReset();
  destroy.mockReset();
});

describe("inquiry attachment foundation", () => {
  it("uses an environment-aware doble-eje folder and two-file default", () => {
    expect(inquiryAttachmentUploadConfig.folder).toMatch(
      /^doble-eje\/(development|staging|production)\/contact-inquiries$/,
    );
    expect(inquiryAttachmentUploadConfig.maxFiles).toBe(2);
    expect(inquiryAttachmentUploadConfig.mimeTypes).toEqual(
      expect.arrayContaining(["application/pdf", "image/png", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]),
    );
  });

  it("rejects empty, oversized, unsupported, and excessive files", () => {
    expect(() => validateInquiryAttachmentFile(file({ size: 0, buffer: Buffer.alloc(0) }))).toThrow(
      "INQUIRY-ATTACHMENT-EMPTY",
    );
    expect(() =>
      validateInquiryAttachmentFile(
        file({
          buffer: Buffer.alloc(inquiryAttachmentUploadConfig.maxBytes + 1),
          size: inquiryAttachmentUploadConfig.maxBytes + 1,
        }),
      ),
    ).toThrow("INQUIRY-ATTACHMENT-TOO-LARGE");
    expect(() => validateInquiryAttachmentFile(file({ mimetype: "text/plain" }))).toThrow(
      "INQUIRY-ATTACHMENT-INVALID-TYPE",
    );
    expect(() => validateInquiryAttachmentFiles([file(), file(), file()])).toThrow(
      "INQUIRY-ATTACHMENT-TOO-MANY",
    );
  });

  it("uses the buffer length at the trust boundary", () => {
    const oversizedBuffer = Buffer.alloc(inquiryAttachmentUploadConfig.maxBytes + 1);
    expect(() =>
      validateInquiryAttachmentFile(file({ buffer: oversizedBuffer, size: 1 })),
    ).toThrow("INQUIRY-ATTACHMENT-TOO-LARGE");
    expect(() =>
      validateInquiryAttachmentFile(file({ buffer: Buffer.from("file"), size: Number.NaN })),
    ).toThrow("INQUIRY-ATTACHMENT-SIZE-MISMATCH");
  });

  it("sanitizes the display name and chooses raw resources for documents", () => {
    const validated = validateInquiryAttachmentFile(file({ originalname: "../factura final!.pdf" }));
    expect(validated.displayName).toBe("factura final.pdf");
    expect(validated.resourceType).toBe("raw");
  });

  it("uploads privately with a random public id inside the configured folder", async () => {
    uploadStream.mockImplementation(((options: Record<string, unknown>, callback: Function) => {
      const stream = new Writable({
        write(_chunk, _encoding, done) {
          done();
        },
      });
      queueMicrotask(() =>
        callback(null, {
          public_id: `${String(options.folder)}/${String(options.public_id)}`,
          format: "pdf",
        }),
      );
      return stream;
    }) as never);

    const stored = await inquiryAttachmentStorage.upload(validateInquiryAttachmentFile(file()));
    const [options] = uploadStream.mock.calls[0] as [Record<string, unknown>];
    expect(options).toMatchObject({
      folder: inquiryAttachmentUploadConfig.folder,
      resource_type: "raw",
      type: "authenticated",
      overwrite: false,
    });
    expect(String(options.public_id)).not.toContain("factura");
    expect(stored.publicId).toContain(`${inquiryAttachmentUploadConfig.folder}/`);
  });

  it("removes an authenticated asset", async () => {
    destroy.mockResolvedValue({ result: "ok" } as never);
    await inquiryAttachmentStorage.remove({ publicId: "doble-eje/x", resourceType: "image" });
    expect(destroy).toHaveBeenCalledWith("doble-eje/x", {
      resource_type: "image",
      type: "authenticated",
      invalidate: true,
    });
  });
});
