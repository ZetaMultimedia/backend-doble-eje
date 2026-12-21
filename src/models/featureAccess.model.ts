import { model, Schema } from "mongoose";
import { USER_ROLE } from "./user.model.js";

enum FEATURE_KEY {
	KIT_COMPATIBILITY_UI = "KIT_COMPATIBILITY_UI",
	WHATSAPP_NOTIFICATIONS = "WHATSAPP_NOTIFICATIONS",
	EMAIL_NOTIFICATIONS = "EMAIL_NOTIFICATIONS",
	DIRECT_PURCHASE = "DIRECT_PURCHASE",
	WEB_PUSH = "WEB_PUSH",
	DELIVERY_PANEL = "DELIVERY_PANEL",
	NOTIFICATION_PREFERENCES = "NOTIFICATION_PREFERENCES",
}

enum FEATURE_AVAILABILITY {
	ACTIVE = "ACTIVE",
	UNDER_CONSTRUCTION = "UNDER_CONSTRUCTION",
	DISABLED = "DISABLED",
}

interface FeatureRolePermission {
	role: USER_ROLE;
	actions: string[];
}

interface FeatureAccess {
	featureKey: FEATURE_KEY;
	availability: FEATURE_AVAILABILITY;
	permissions: FeatureRolePermission[];
	updatedAt: Date;
	createdAt: Date;
}

const featureAccessSchema = new Schema<FeatureAccess>(
	{
		featureKey: {
			type: String,
			enum: Object.values(FEATURE_KEY),
			required: true,
			unique: true,
			index: true,
		},
		availability: {
			type: String,
			enum: Object.values(FEATURE_AVAILABILITY),
			required: true,
			default: FEATURE_AVAILABILITY.ACTIVE,
		},
		permissions: {
			type: [
				{
					role: { type: String, enum: Object.values(USER_ROLE), required: true },
					actions: { type: [String], required: true, default: [] },
				},
			],
			default: [],
		},
	},
	{ timestamps: true },
);

const FeatureAccessModel = model<FeatureAccess>(
	"FeatureAccess",
	featureAccessSchema,
	"FeatureAccess",
);

export type { FeatureAccess, FeatureRolePermission };
export { FEATURE_AVAILABILITY, FEATURE_KEY, FeatureAccessModel };
