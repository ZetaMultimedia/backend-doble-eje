import { model, Schema, Types } from "mongoose";

// GENERAL: a question about products or orders.
// VISIT: a request to schedule a visit of the integral service.
enum INQUIRY_TYPE {
	GENERAL = "GENERAL",
	VISIT = "VISIT",
}

// NEW -> CONTACTED -> VISIT_SCHEDULED -> CLOSED (the admin can move freely
// between them; CLOSED can be reopened).
enum INQUIRY_STATUS {
	NEW = "NEW",
	CONTACTED = "CONTACTED",
	VISIT_SCHEDULED = "VISIT_SCHEDULED",
	CLOSED = "CLOSED",
}

interface Inquiry {
	name: string;
	lastName: string;
	dni: string;
	address: string;
	email: string;
	phone?: string;
	type: INQUIRY_TYPE;
	preferredDate?: Date;
	preferredTime?: string;
	availabilityWeekdays: number[];
	availabilityWindows: AvailabilityWindow[];
	scheduledVisitAt?: Date;
	message: string;
	userId?: Types.ObjectId;
	attachments: InquiryAttachment[];
	status: INQUIRY_STATUS;
	notes: string;
	createdAt: Date;
	updatedAt: Date;
}

interface InquiryAttachment {
	displayName: string;
	bytes: number;
	mimeType: string;
	publicId: string;
	resourceType: "image" | "raw";
	format?: string;
}

interface AvailabilityWindow {
	date: Date;
	timeFrom: string;
	timeTo: string;
}

const inquirySchema = new Schema<Inquiry>(
	{
		name: { type: String, required: true, trim: true, maxlength: 80 },
		lastName: { type: String, required: true, trim: true, maxlength: 80 },
		dni: { type: String, required: true, trim: true, maxlength: 20 },
		address: { type: String, required: true, trim: true, maxlength: 200 },
		email: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
		phone: { type: String, trim: true, maxlength: 30 },
		type: {
			type: String,
			enum: Object.values(INQUIRY_TYPE),
			default: INQUIRY_TYPE.GENERAL,
			required: true,
		},
		preferredDate: { type: Date },
		preferredTime: { type: String, trim: true, maxlength: 50 },
		availabilityWeekdays: {
			type: [Number],
			default: [],
			validate: {
				validator: (days: number[]) =>
					days.length <= 6 && days.every((day) => Number.isInteger(day) && day >= 1 && day <= 6) &&
					new Set(days).size === days.length,
				message: "Los días disponibles deben ser de lunes a sábado y no repetirse",
			},
		},
		availabilityWindows: {
			type: [
				{
					date: { type: Date, required: true },
					timeFrom: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
					timeTo: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
				},
			],
			default: [],
			validate: {
				validator: (windows: AvailabilityWindow[]) => windows.length <= 5,
				message: "Una consulta puede tener hasta 5 opciones de disponibilidad",
			},
		},
		// Confirmed visit date/time set by an admin (preferredDate/Time are the customer's original preference).
		scheduledVisitAt: { type: Date },
		message: { type: String, required: true, trim: true, maxlength: 1000 },
		userId: { type: Schema.Types.ObjectId, ref: "User" },
		attachments: {
			type: [
				{
					displayName: { type: String, required: true, trim: true, maxlength: 120 },
					bytes: { type: Number, required: true, min: 1 },
					mimeType: { type: String, required: true, trim: true },
					publicId: { type: String, required: true, trim: true },
					resourceType: { type: String, enum: ["image", "raw"], required: true },
					format: { type: String, trim: true },
				},
			],
			default: [],
			validate: {
				validator: (attachments: InquiryAttachment[]) => attachments.length <= 2,
				message: "Una consulta puede tener hasta 2 archivos adjuntos",
			},
		},
		status: {
			type: String,
			enum: Object.values(INQUIRY_STATUS),
			default: INQUIRY_STATUS.NEW,
			required: true,
		},
		// Internal notes for the team; never shown to the customer.
		notes: { type: String, trim: true, maxlength: 1000, default: "" },
	},
	{ timestamps: true },
);

// Admin panel: newest first, optionally filtered by status or type.
inquirySchema.index({ status: 1, createdAt: -1 });
inquirySchema.index({ type: 1, createdAt: -1 });

const InquiryModel = model<Inquiry>("Inquiry", inquirySchema, "Inquiries");

export type { AvailabilityWindow, Inquiry };
export { INQUIRY_STATUS, INQUIRY_TYPE, InquiryModel };
