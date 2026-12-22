import { model, Schema } from "mongoose";
import { USER_ROLE } from "./user.model.js";

enum FEATURE_KEY {
	FEATURE_ROLE_PERMISSIONS = "FEATURE_ROLE_PERMISSIONS",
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

const FEATURE_ACTIONS: Record<FEATURE_KEY, readonly string[]> = {
	[FEATURE_KEY.FEATURE_ROLE_PERMISSIONS]: ["read", "manage"],
	[FEATURE_KEY.KIT_COMPATIBILITY_UI]: ["read", "manage"],
	[FEATURE_KEY.WHATSAPP_NOTIFICATIONS]: ["read", "manage", "send"],
	[FEATURE_KEY.EMAIL_NOTIFICATIONS]: ["read", "manage", "send"],
	[FEATURE_KEY.DIRECT_PURCHASE]: ["read", "buy", "manage"],
	[FEATURE_KEY.WEB_PUSH]: ["read", "manage", "send"],
	[FEATURE_KEY.DELIVERY_PANEL]: ["read_assigned", "update_delivery_status", "manage"],
	[FEATURE_KEY.NOTIFICATION_PREFERENCES]: ["read_own", "update_own"],
};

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
export { FEATURE_ACTIONS, FEATURE_AVAILABILITY, FEATURE_KEY, FeatureAccessModel };
