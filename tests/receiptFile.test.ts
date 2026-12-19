import { describe, expect, it } from "vitest";
import {
	checkDeclaredType,
	extensionForMime,
	resourceTypeForMime,
	sniffMime,
	validateReceiptFile,
} from "../src/utils/receiptFile.js";
import { jpeg, pdf, plainText, png, webp } from "./helpers/receiptFixtures.js";

const file = (originalname: string, mimetype: string, buffer: Buffer) => ({
	originalname,
	mimetype,
	buffer,
	size: buffer.length,
});

describe("receipt file validation", () => {
	it("recognizes JPG, PNG, WEBP and PDF by their first bytes", () => {
		expect(sniffMime(jpeg)).toBe("image/jpeg");
		expect(sniffMime(png)).toBe("image/png");
		expect(sniffMime(webp)).toBe("image/webp");
		expect(sniffMime(pdf)).toBe("application/pdf");
		expect(sniffMime(plainText)).toBeNull();
	});

	it("accepts each allowed type with a matching extension", () => {
		expect(validateReceiptFile(file("a.jpg", "image/jpeg", jpeg)).resourceType).toBe("image");
		expect(validateReceiptFile(file("a.JPEG", "image/jpeg", jpeg)).mime).toBe("image/jpeg");
		expect(validateReceiptFile(file("a.png", "image/png", png)).mime).toBe("image/png");
		expect(validateReceiptFile(file("a.webp", "image/webp", webp)).mime).toBe("image/webp");
		expect(validateReceiptFile(file("a.pdf", "application/pdf", pdf)).resourceType).toBe("raw");
	});

	it("ignores MIME parameters such as charset", () => {
		expect(validateReceiptFile(file("a.png", "image/png; charset=binary", png)).mime).toBe("image/png");
	});

	it("rejects MIME types that are not allowed", () => {
		expect(() => checkDeclaredType("a.txt", "text/plain")).toThrow("RECEIPT-INVALID-TYPE");
		expect(() => checkDeclaredType("a.svg", "image/svg+xml")).toThrow("RECEIPT-INVALID-TYPE");
	});

	it("rejects extensions that do not match the MIME type", () => {
		expect(() => checkDeclaredType("a.exe", "image/png")).toThrow("RECEIPT-INVALID-EXTENSION");
		expect(() => checkDeclaredType("a.png.exe", "image/png")).toThrow("RECEIPT-INVALID-EXTENSION");
		expect(() => checkDeclaredType("a", "image/png")).toThrow("RECEIPT-INVALID-EXTENSION");
		expect(() => checkDeclaredType("a.pdf", "image/png")).toThrow("RECEIPT-INVALID-EXTENSION");
	});

	it("rejects a file whose content is not what it claims", () => {
		expect(() => validateReceiptFile(file("a.png", "image/png", plainText))).toThrow(
			"RECEIPT-CONTENT-MISMATCH",
		);
		expect(() => validateReceiptFile(file("a.png", "image/png", pdf))).toThrow(
			"RECEIPT-CONTENT-MISMATCH",
		);
	});

	it("rejects empty files", () => {
		expect(() => validateReceiptFile(file("a.png", "image/png", Buffer.alloc(0)))).toThrow(
			"RECEIPT-EMPTY-FILE",
		);
	});

	it("rejects files over the size limit", () => {
		const big = Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]);
		expect(() => validateReceiptFile(file("a.png", "image/png", big))).toThrow(
			"RECEIPT-FILE-TOO-LARGE",
		);
	});

	it("picks the extension used to serve each type", () => {
		expect(extensionForMime("image/jpeg")).toBe("jpg");
		expect(extensionForMime("application/pdf")).toBe("pdf");
	});

	it("derives the Cloudinary resource type from the MIME type", () => {
		expect(resourceTypeForMime("image/webp")).toBe("image");
		expect(resourceTypeForMime("application/pdf")).toBe("raw");
	});
});