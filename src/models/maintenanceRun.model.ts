import { model, Schema } from "mongoose";

interface MaintenanceRun {
	job: string;
	reportKey?: string;
	status: "COMPLETED" | "FAILED";
	dryRun: boolean;
	scanned: number;
	candidates: number;
	deleted: number;
	skipped: number;
	failed: number;
	startedAt: Date;
	completedAt: Date;
	error?: string;
}

const maintenanceRunSchema = new Schema<MaintenanceRun>(
	{
		job: { type: String, required: true, trim: true, maxlength: 80, index: true },
		reportKey: { type: String, trim: true, maxlength: 128 },
		status: { type: String, enum: ["COMPLETED", "FAILED"], required: true },
		dryRun: { type: Boolean, required: true },
		scanned: { type: Number, required: true, min: 0 },
		candidates: { type: Number, required: true, min: 0 },
		deleted: { type: Number, required: true, min: 0 },
		skipped: { type: Number, required: true, min: 0 },
		failed: { type: Number, required: true, min: 0 },
		startedAt: { type: Date, required: true },
		completedAt: { type: Date, required: true },
		error: { type: String, trim: true, maxlength: 500 },
	},
	{ timestamps: true },
);

maintenanceRunSchema.index({ job: 1, completedAt: -1 });

const MaintenanceRunModel = model<MaintenanceRun>("MaintenanceRun", maintenanceRunSchema, "MaintenanceRuns");

export type { MaintenanceRun };
export { MaintenanceRunModel };
