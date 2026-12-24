import { isValidObjectId, Types } from "mongoose";
import { INQUIRY_STATUS, INQUIRY_TYPE, type AvailabilityWindow } from "../models/inquiry.model.js";
import { NOTIFICATION_EVENT } from "../models/notification.model.js";
import { inquiryAttachmentStorage } from "../services/inquiryAttachmentStorage.service.js";
import { inquiryServices } from "../services/inquiry.service.js";
import { notificationEventService } from "../services/notificationEvent.service.js";
import { businessHoursSettingsService } from "../services/businessHoursSettings.service.js";
import { validateScheduledDate } from "../services/businessHours.service.js";
import {
	type UploadedInquiryAttachmentFile,
	validateInquiryAttachmentFiles,
} from "../utils/inquiryAttachmentFile.js";

interface CreateInput {
	name: string;
	lastName: string;
	dni: string;
	address: string;
	email: string;
	phone?: string;
	type?: INQUIRY_TYPE;
	preferredDate?: Date;
	preferredTime?: string;
	availabilityWeekdays?: number[];
	availabilityWindows?: AvailabilityWindow[];
	message: string;
	userId?: string;
	attachments?: UploadedInquiryAttachmentFile[];
}

interface ListQuery {
	page: number;
	limit: number;
	status?: INQUIRY_STATUS;
	type?: INQUIRY_TYPE;
}

interface UpdateInput {
	status?: INQUIRY_STATUS;
	notes?: string;
	scheduledVisitAt?: Date | null;
}

export const inquiryUseCases = {
	// Public: status and notes are always set by the backend, never by the form.
	create: async (input: CreateInput) => {
		const files = input.attachments ?? [];
		if (files.length > 0 && !input.userId) {
			throw new Error("INQUIRY-ATTACHMENTS-AUTH-REQUIRED");
		}

		const validatedFiles = validateInquiryAttachmentFiles(files);
		const storedAttachments = [];
		try {
			for (const file of validatedFiles) {
				storedAttachments.push(await inquiryAttachmentStorage.upload(file));
			}

			return await inquiryServices.create({
				name: input.name,
				lastName: input.lastName,
				dni: input.dni,
				address: input.address,
				email: input.email,
				phone: input.phone || undefined,
				type: input.type ?? INQUIRY_TYPE.GENERAL,
				preferredDate: input.preferredDate,
				preferredTime: input.preferredTime || undefined,
				availabilityWeekdays: input.type === INQUIRY_TYPE.VISIT ? input.availabilityWeekdays ?? [] : [],
				availabilityWindows:
					input.type === INQUIRY_TYPE.VISIT ? input.availabilityWindows ?? [] : [],
				message: input.message,
				userId: input.userId ? new Types.ObjectId(input.userId) : undefined,
				attachments: storedAttachments,
			});
		} catch (error) {
			await Promise.allSettled(
				storedAttachments.map((attachment) => inquiryAttachmentStorage.remove(attachment)),
			);
			throw error;
		}
	},

	list: async ({ page, limit, status, type }: ListQuery) => {
		const filter: Record<string, unknown> = {};
		if (status) filter.status = status;
		if (type) filter.type = type;
		const { items, total } = await inquiryServices.list({
			filter,
			skip: (page - 1) * limit,
			limit,
		});
		return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
	},

	getById: async (id: string) => {
		if (!isValidObjectId(id)) throw new Error("INQUIRY-NOT-FOUND");
		const inquiry = await inquiryServices.findById(id);
		if (!inquiry) throw new Error("INQUIRY-NOT-FOUND");
		return inquiry;
	},

	update: async (id: string, changes: UpdateInput) => {
		if (!isValidObjectId(id)) throw new Error("INQUIRY-NOT-FOUND");
		if (changes.scheduledVisitAt !== undefined && changes.scheduledVisitAt !== null) {
			const result = validateScheduledDate(
				changes.scheduledVisitAt,
				new Date(),
				await businessHoursSettingsService.getConfig(),
			);
			if (!result.ok) throw new Error(`SCHEDULED-DATE-${result.code}`);
		}
		const allowed: UpdateInput = {};
		if (changes.status !== undefined) allowed.status = changes.status;
		if (changes.notes !== undefined) allowed.notes = changes.notes;
		if (changes.scheduledVisitAt !== undefined) allowed.scheduledVisitAt = changes.scheduledVisitAt;
		const inquiry = await inquiryServices.update(id, allowed);
		if (!inquiry) throw new Error("INQUIRY-NOT-FOUND");
		if (inquiry.userId && changes.scheduledVisitAt) {
			void notificationEventService
				.emit({
					userId: String(inquiry.userId),
					event: NOTIFICATION_EVENT.VISIT_CONFIRMED,
					data: {
						inquiryId: String(inquiry._id),
						scheduledVisitAt: changes.scheduledVisitAt.toISOString(),
					},
					scheduledAt: changes.scheduledVisitAt,
					dedupeKey: `visit:${String(inquiry._id)}:${changes.scheduledVisitAt.toISOString()}`,
				})
				.catch((error) => console.error("Error al crear notificación de visita", error));
		}
		return inquiry;
	},
};
