import { QueryFilter } from "mongoose";
import { Zone, ZoneModel } from "../models/zone.model.js";
import { OrderModel } from "../models/order.model.js";

type NewZone = Omit<
	Zone,
	| "createdAt"
	| "updatedAt"
	| "pendingDeletion"
	| "pendingDeletionRequestedAt"
	| "pendingDeletionRequestedBy"
	| "pendingDeletionReason"
>;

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
		return await ZoneModel.findByIdAndUpdate(id, changes, { returnDocument: "after", runValidators: true });
	},
	delete: async (id: string) => {
		return await ZoneModel.findByIdAndDelete(id);
	},
	countOrders: async (id: string) => OrderModel.countDocuments({ delivery_zone_id: id }),
	markPendingDeletion: async (id: string, requestedBy: string, reason: string) =>
		ZoneModel.findByIdAndUpdate(
			id,
			{
				active: false,
				pendingDeletion: true,
				pendingDeletionRequestedAt: new Date(),
				pendingDeletionRequestedBy: requestedBy,
				pendingDeletionReason: reason,
			},
			{ returnDocument: "after", runValidators: true },
		),
	// Active zones that contain the point, smallest first (most specific).
	findContaining: async (lng: number, lat: number) => {
		return await ZoneModel.find({
			active: true,
			area: { $geoIntersects: { $geometry: { type: "Point", coordinates: [lng, lat] } } },
		}).sort({ areaKm2: 1, createdAt: 1 });
	},
};
