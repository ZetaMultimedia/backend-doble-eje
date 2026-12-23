import { QueryFilter } from "mongoose";
import { Inquiry, InquiryModel } from "../models/inquiry.model.js";

type NewInquiry = Omit<Inquiry, "status" | "notes" | "createdAt" | "updatedAt">;
type InquiryChanges = Partial<Pick<Inquiry, "status" | "notes">> & { scheduledVisitAt?: Date | null };

interface ListOptions {
	filter: QueryFilter<Inquiry>;
	skip: number;
	limit: number;
}

export const inquiryServices = {
	create: async (inquiry: NewInquiry) => {
		return await InquiryModel.create(inquiry);
	},
	list: async ({ filter, skip, limit }: ListOptions) => {
		const [items, total] = await Promise.all([
			InquiryModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
			InquiryModel.countDocuments(filter),
		]);
		return { items, total };
	},
	findById: async (id: string) => {
		return await InquiryModel.findById(id);
	},
	update: async (id: string, changes: InquiryChanges) => {
		const { scheduledVisitAt, ...rest } = changes;
		const $set: Record<string, unknown> = { ...rest };
		const update: Record<string, unknown> = {};

		if (scheduledVisitAt === null) {
			update.$unset = { scheduledVisitAt: 1 };
		} else if (scheduledVisitAt !== undefined) {
			$set.scheduledVisitAt = scheduledVisitAt;
		}

		if (Object.keys($set).length > 0) update.$set = $set;

		return await InquiryModel.findByIdAndUpdate(id, update, {
			returnDocument: "after",
			runValidators: true,
		});
	},
};
