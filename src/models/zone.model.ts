import { model, Schema, Types } from "mongoose";

// A delivery zone drawn by the admin on the map (Leaflet), with the days it
// is served. MongoDB answers "which zone contains this point?" with a
// 2dsphere index and $geoIntersects, without extra libraries.

// GeoJSON Polygon: [ring][position][lng, lat]. The first ring is the outline;
// the next ones (optional) are holes. Every ring is closed (first = last).
interface ZoneArea {
	type: "Polygon";
	coordinates: number[][][];
}

interface Zone {
	name: string;
	description: string;
	area: ZoneArea;
	// 0 = domingo ... 6 = sábado (same as JavaScript's Date#getDay).
	deliveryDays: number[];
	// Map color for the admin panel and the checkout map.
	color: string;
	active: boolean;
	// Approximate surface, used to pick the most specific zone when zones overlap.
	areaKm2: number;
	createdAt: Date;
	updatedAt: Date;
	pendingDeletion: boolean;
	pendingDeletionRequestedAt?: Date | null;
	pendingDeletionRequestedBy?: Types.ObjectId | null;
	pendingDeletionReason?: string;
}

const areaSchema = new Schema<ZoneArea>(
	{
		type: { type: String, enum: ["Polygon"], required: true, default: "Polygon" },
		coordinates: { type: [[[Number]]], required: true },
	},
	{ _id: false },
);

const zoneSchema = new Schema<Zone>(
	{
		name: { type: String, required: true, trim: true, maxlength: 60 },
		description: { type: String, trim: true, maxlength: 255, default: "" },
		area: { type: areaSchema, required: true },
		deliveryDays: { type: [Number], required: true },
		color: { type: String, trim: true, default: "#c8101c" },
		active: { type: Boolean, default: true },
		areaKm2: { type: Number, required: true, min: 0 },
		pendingDeletion: { type: Boolean, default: false },
		pendingDeletionRequestedAt: { type: Date, default: null },
		pendingDeletionRequestedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
		pendingDeletionReason: { type: String, default: "" },
	},
	{ timestamps: true },
);

zoneSchema.index({ area: "2dsphere" });
// Case-insensitive unique names ("Centro" and "centro" are the same zone).
zoneSchema.index({ name: 1 }, { unique: true, collation: { locale: "es", strength: 2 } });

const ZoneModel = model<Zone>("Zone", zoneSchema, "Zones");

export type { Zone, ZoneArea };
export { ZoneModel };
