import { QueryFilter } from "mongoose";
import { Zone, ZoneModel } from "../models/zone.model.js";

type NewZone = Omit<Zone, "createdAt" | "updatedAt">;

export const zoneServices = {
	list: async (filter: QueryFilter<Zone>) => {
		return await ZoneModel.find(filter).sort({ name: 1 }).collation({ locale: "es" });
	},
	findById: async (id: string) => {
		return await ZoneModel.findById(id);
	},
	create: async (zone: NewZone) => {
		return await ZoneModel.create(zone);
	},
	update: async (id: string, changes: Partial<NewZone>) => {
		return await ZoneModel.findByIdAndUpdate(id, changes, { new: true, runValidators: true });
	},
	delete: async (id: string) => {
		return await ZoneModel.findByIdAndDelete(id);
	},
	// Active zones that contain the point, smallest first (most specific).
	findContaining: async (lng: number, lat: number) => {
		return await ZoneModel.find({
			active: true,
			area: { $geoIntersects: { $geometry: { type: "Point", coordinates: [lng, lat] } } },
		}).sort({ areaKm2: 1, createdAt: 1 });
	},
};
