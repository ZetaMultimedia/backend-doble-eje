import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	create: vi.fn(),
	upload: vi.fn(),
	remove: vi.fn(),
}));

vi.mock("../src/services/inquiry.service.js", () => ({
	inquiryServices: {
		create: state.create,
	},
}));

vi.mock("../src/services/inquiryAttachmentStorage.service.js", () => ({
	inquiryAttachmentStorage: {
		upload: state.upload,
		remove: state.remove,
	},
}));

const { inquiryUseCases } = await import("../src/useCases/inquiry.useCases.js");

const validInput = {
	name: "Ana Gómez",
	email: "ana@test.com",
	message: "Necesito información sobre un producto.",
};

const attachment = (name: string) => ({
	buffer: Buffer.from("%PDF"),
	mimetype: "application/pdf",
	originalname: name,
	size: 4,
});

beforeEach(() => {
	state.create.mockReset();
	state.upload.mockReset();
	state.remove.mockReset();
	state.upload.mockImplementation(async (file) => ({
		displayName: file.displayName,
		bytes: file.size,
		mimeType: file.mimetype,
		publicId: `test/${file.displayName}`,
		resourceType: file.resourceType,
	}));
});

describe("inquiry creation attachments", () => {
	it("persists the authenticated owner and attachment metadata", async () => {
		state.create.mockImplementation(async (input) => input);
		const userId = new Types.ObjectId().toString();

		const created = await inquiryUseCases.create({
			...validInput,
			userId,
			attachments: [attachment("document.pdf")],
		});

		expect(created.userId.toString()).toBe(userId);
		expect(created.attachments).toHaveLength(1);
		expect(state.upload).toHaveBeenCalledOnce();
	});

	it("removes uploaded assets when inquiry persistence fails", async () => {
		const stored = {
			displayName: "document.pdf",
			bytes: 4,
			mimeType: "application/pdf",
			publicId: "test/document.pdf",
			resourceType: "raw" as const,
		};
		state.upload.mockResolvedValue(stored);
		state.create.mockRejectedValue(new Error("database unavailable"));

		await expect(
			inquiryUseCases.create({
				...validInput,
				userId: new Types.ObjectId().toString(),
				attachments: [attachment("document.pdf")],
			}),
		).rejects.toThrow("database unavailable");
		expect(state.remove).toHaveBeenCalledWith(stored);
	});
});
