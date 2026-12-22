import { isValidObjectId } from "mongoose";
import type { Zone, ZoneArea } from "../models/zone.model.js";
import { zoneServices } from "../services/zone.service.js";
import { closeRings, polygonAreaKm2 } from "../utils/geo.js";
import { authUseCases } from "./auth.useCases.js";

interface ZoneInput {
	name?: string;
	description?: string;
	area?: ZoneArea;
	deliveryDays?: number[];
	color?: string;
	active?: boolean;
}

function normalizeArea(area: ZoneArea): ZoneArea {
	return { type: "Polygon", coordinates: closeRings(area.coordinates) };
}

const sortDays = (days: number[]) => [...days].sort((a, b) => a - b);

// Mongo errors that mean "bad data", not a server failure.
function mapMongoError(error: unknown): never {
	const code = (error as { code?: number })?.code;
	if (code === 11000) throw new Error("ZONE-NAME-TAKEN");
	// 16755: "Can't extract geo keys" (edges that cross each other, etc.).
	if (code === 16755 || /geo keys|Loop is not valid|Edges .* cross/i.test(String(error))) {
		throw new Error("ZONE-INVALID-AREA");
	}
	throw error;
}

export const zoneUseCases = {
	// Public: active zones (name, days, area and color for the checkout map).
	// Admins can ask for the inactive ones too.
	list: async (includeInactive = false) => {
		return await zoneServices.list(includeInactive ? {} : { active: true });
	},

	getById: async (id: string) => {
		if (!isValidObjectId(id)) throw new Error("ZONE-NOT-FOUND");
		const zone = await zoneServices.findById(id);
		if (!zone) throw new Error("ZONE-NOT-FOUND");
		return zone;
	},

	create: async (input: Required<Pick<ZoneInput, "name" | "area" | "deliveryDays">> & ZoneInput) => {
		const area = normalizeArea(input.area);
		try {
			return await zoneServices.create({
				name: input.name,
				description: input.description ?? "",
				area,
				deliveryDays: sortDays(input.deliveryDays),
				color: input.color ?? "#c8101c",
				active: input.active ?? true,
				areaKm2: polygonAreaKm2(area),
			});
		} catch (error) {
			return mapMongoError(error);
		}
	},

	update: async (id: string, input: ZoneInput) => {
		if (!isValidObjectId(id)) throw new Error("ZONE-NOT-FOUND");
		const changes: Partial<Zone> = {};
		if (input.name !== undefined) changes.name = input.name;
		if (input.description !== undefined) changes.description = input.description;
		if (input.color !== undefined) changes.color = input.color;
		if (input.active !== undefined) changes.active = input.active;
		if (input.deliveryDays !== undefined) changes.deliveryDays = sortDays(input.deliveryDays);
		if (input.area !== undefined) {
			changes.area = normalizeArea(input.area);
			changes.areaKm2 = polygonAreaKm2(changes.area);
		}
		try {
			const zone = await zoneServices.update(id, changes);
			if (!zone) throw new Error("ZONE-NOT-FOUND");
			return zone;
		} catch (error) {
			if (error instanceof Error && error.message === "ZONE-NOT-FOUND") throw error;
			return mapMongoError(error);
		}
	},

	delete: async (id: string, password: string, requesterId: string) => {
		if (!isValidObjectId(id)) throw new Error("ZONE-NOT-FOUND");
		await authUseCases.verifyCurrentPassword(requesterId, password);
		const zone = await zoneServices.findById(id);
		if (!zone) throw new Error("ZONE-NOT-FOUND");
		const orderCount = await zoneServices.countOrders(id);
		if (orderCount > 0) {
			await zoneServices.markPendingDeletion(id, requesterId, `Tiene ${orderCount} pedido(s) asociado(s)`);
			return { deferred: true };
		}
		await zoneServices.delete(id);
		return { deferred: false };
	},

	// Which zone serves this point. Zones may overlap (e.g. "Centro" inside
	// "Gran San Miguel"): the smallest one wins because it is the most specific.
	// null means no zone covers it: the order is resolved by hand.
	// Reused by the checkout and shipping (30 - endpoint/shipping).
	findForPoint: async (lng: number, lat: number) => {
		const [zone] = await zoneServices.findContaining(lng, lat);
		return zone ?? null;
	},
};
