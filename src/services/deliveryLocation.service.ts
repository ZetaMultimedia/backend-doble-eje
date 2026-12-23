import { DeliveryLocationModel, type IDeliveryLocation } from "../models/destination.models.js";
import type { QueryFilter } from "mongoose";

export interface DeliveryLocationInput {
	address?: string;
	postalCode?: string;
	city?: string;
	province?: string;
	availableForShipping?: boolean;
	reference?: string;
	longitude: number;
	latitude: number;
}

export const deliveryLocationService = {
	findForUser: async (userId: string) =>
		DeliveryLocationModel.findOne({ user: userId } as QueryFilter<IDeliveryLocation>).sort({ updatedAt: -1 }),

	upsertForUser: async (userId: string, input: DeliveryLocationInput) =>
		DeliveryLocationModel.findOneAndUpdate(
			{ user: userId } as QueryFilter<IDeliveryLocation>,
			{
				user: userId,
				address: input.address,
				postalCode: input.postalCode,
				city: input.city,
				province: input.province,
				availableForShipping: input.availableForShipping,
				reference: input.reference,
				location: { type: "Point", coordinates: [input.longitude, input.latitude] },
			},
			{ upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
		),
};
