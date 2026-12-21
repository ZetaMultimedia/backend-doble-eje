import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Credenciales falsas: nada de esto llega a Cloudinary. Las llamadas de subida y
// borrado se interceptan, y las URL firmadas se arman sin conexión.
process.env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
process.env.CLOUDINARY_API_KEY = "123456789";
process.env.CLOUDINARY_API_SECRET = "fake-secret";

const { cloudinary } = await import("../src/config/cloudinary.js");
const { getReceiptFolder, receiptStorage } = await import(
	"../src/services/receiptStorage.service.js"
);

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	delete process.env.CLOUDINARY_ENV_FOLDER;
});

describe("receipt folder", () => {
	const nodeEnv = process.env.NODE_ENV;
	afterEach(() => {
		process.env.NODE_ENV = nodeEnv;
	});

	it("uses a separate folder for each environment", () => {
		process.env.NODE_ENV = "development";
		expect(getReceiptFolder()).toBe("doble-eje/development/payment-receipts");

		process.env.NODE_ENV = "production";
		expect(getReceiptFolder()).toBe("doble-eje/production/payment-receipts");

		process.env.CLOUDINARY_ENV_FOLDER = "staging";
		expect(getReceiptFolder()).toBe("doble-eje/staging/payment-receipts");
	});

	it("cleans the folder name so it cannot climb out of the receipts folder", () => {
		process.env.CLOUDINARY_ENV_FOLDER = "../Prod/ x";
		expect(getReceiptFolder()).toBe("doble-eje/prodx/payment-receipts");
	});
});

describe("upload", () => {
	function captureUpload() {
		const calls: Record<string, unknown>[] = [];
		vi.spyOn(cloudinary.uploader, "upload_stream").mockImplementation(((
			options: Record<string, unknown>,
			callback: (error: unknown, result: unknown) => void,
		) => {
			calls.push(options);
			return {
				end: () =>
					callback(undefined, {
						secure_url: "https://res.cloudinary.com/demo-cloud/image/authenticated/v1/x.png",
						public_id: `${String(options.folder)}/${String(options.public_id)}`,
						format: "png",
					}),
			};
		}) as never);
		return calls;
	}

	it("sends images as private (authenticated) files in the environment folder", async () => {
		const calls = captureUpload();
		const stored = await receiptStorage.upload(Buffer.from("x"), "image");

		expect(calls[0]).toMatchObject({
			folder: "doble-eje/test/payment-receipts",
			resource_type: "image",
			type: "authenticated",
			overwrite: false,
		});
		expect(String(calls[0]?.public_id)).toMatch(/^[0-9a-f-]{36}$/);
		expect(stored).toMatchObject({ resource_type: "image", format: "png" });
		expect(stored.public_id.startsWith("doble-eje/test/payment-receipts/")).toBe(true);
		expect(stored.url).toMatch(/^https:\/\//);
	});

	it("fails with NOT-CONFIGURED (503) when Cloudinary has no credentials", async () => {
		const upload = vi.spyOn(cloudinary.uploader, "upload_stream");
		const saved = cloudinary.config();
		const keys = { cloud_name: saved.cloud_name, api_key: saved.api_key, api_secret: saved.api_secret };
		cloudinary.config({ api_secret: "" });
		try {
			await expect(receiptStorage.upload(Buffer.from("x"), "image")).rejects.toThrow("RECEIPT-STORAGE-NOT-CONFIGURED");
			expect(upload).not.toHaveBeenCalled();
		} finally {
			cloudinary.config(keys);
		}
	});

	it("sends PDFs as raw files that keep their extension", async () => {
		const calls = captureUpload();
		await receiptStorage.upload(Buffer.from("x"), "raw");
		expect(calls[0]).toMatchObject({ resource_type: "raw", type: "authenticated" });
		expect(String(calls[0]?.public_id)).toMatch(/\.pdf$/);
	});

	it("turns a Cloudinary failure into RECEIPT-STORAGE-UNAVAILABLE", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.spyOn(cloudinary.uploader, "upload_stream").mockImplementation(((
			_options: unknown,
			callback: (error: unknown) => void,
		) => ({ end: () => callback(new Error("boom")) })) as never);

		await expect(receiptStorage.upload(Buffer.from("x"), "image")).rejects.toThrow(
			"RECEIPT-STORAGE-UNAVAILABLE",
		);
	});
});

describe("fetch", () => {
	beforeEach(() => {
		vi.spyOn(console, "error").mockImplementation(() => {});
	});

	it("downloads images with a signed URL for the private asset", async () => {
		const fetchMock = vi.fn(async () => new Response(Buffer.from("imagen")));
		vi.stubGlobal("fetch", fetchMock);

		const buffer = await receiptStorage.fetch({
			public_id: "doble-eje/test/payment-receipts/abc",
			resource_type: "image",
			format: "png",
		});

		const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
		expect(url).toMatch(
			/^https:\/\/res\.cloudinary\.com\/demo-cloud\/image\/authenticated\/s--[\w-]+--\/(v1\/)?doble-eje\/test\/payment-receipts\/abc\.png(\?.*)?$/,
		);
		expect(buffer.toString()).toBe("imagen");
	});

	it("downloads PDFs from the raw delivery path", async () => {
		const fetchMock = vi.fn(async () => new Response(Buffer.from("pdf")));
		vi.stubGlobal("fetch", fetchMock);

		await receiptStorage.fetch({
			public_id: "doble-eje/test/payment-receipts/abc.pdf",
			resource_type: "raw",
			format: "pdf",
		});
		expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toMatch(
			/\/raw\/authenticated\/s--[\w-]+--\/(v1\/)?doble-eje\/test\/payment-receipts\/abc\.pdf(\?.*)?$/,
		);
	});

	it("fails with RECEIPT-STORAGE-UNAVAILABLE when Cloudinary does not answer 200", async () => {
		vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 404 })));
		await expect(
			receiptStorage.fetch({ public_id: "x", resource_type: "image", format: "png" }),
		).rejects.toThrow("RECEIPT-STORAGE-UNAVAILABLE");

		vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network"))));
		await expect(
			receiptStorage.fetch({ public_id: "x", resource_type: "image", format: "png" }),
		).rejects.toThrow("RECEIPT-STORAGE-UNAVAILABLE");
	});
});

describe("remove", () => {
	it("destroys the private asset and refreshes the CDN", async () => {
		const destroy = vi.spyOn(cloudinary.uploader, "destroy").mockResolvedValue({ result: "ok" } as never);
		await receiptStorage.remove({ public_id: "doble-eje/test/payment-receipts/abc", resource_type: "image" });
		expect(destroy).toHaveBeenCalledWith("doble-eje/test/payment-receipts/abc", {
			resource_type: "image",
			type: "authenticated",
			invalidate: true,
		});
	});
});