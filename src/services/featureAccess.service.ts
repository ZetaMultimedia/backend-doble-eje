import {
	FEATURE_AVAILABILITY,
	FEATURE_KEY,
	FeatureAccessModel,
	type FeatureAccess,
} from "../models/featureAccess.model.js";
import { USER_ROLE } from "../models/user.model.js";

type PermissionMap = Partial<Record<USER_ROLE, string[]>>;
type FeatureDefinition = {
	availability: FEATURE_AVAILABILITY;
	permissions: PermissionMap;
};

const ALL_ADMIN_ACTIONS = ["read", "manage"];

const FEATURE_DEFAULTS: Record<FEATURE_KEY, FeatureDefinition> = {
	[FEATURE_KEY.KIT_COMPATIBILITY_UI]: {
		availability: FEATURE_AVAILABILITY.ACTIVE,
		permissions: {
			[USER_ROLE.ADMIN]: ALL_ADMIN_ACTIONS,
			[USER_ROLE.MASTER_ADMIN]: ALL_ADMIN_ACTIONS,
		},
	},
	[FEATURE_KEY.WHATSAPP_NOTIFICATIONS]: {
		availability: FEATURE_AVAILABILITY.UNDER_CONSTRUCTION,
		permissions: {},
	},
	[FEATURE_KEY.EMAIL_NOTIFICATIONS]: {
		availability: FEATURE_AVAILABILITY.UNDER_CONSTRUCTION,
		permissions: {},
	},
	[FEATURE_KEY.DIRECT_PURCHASE]: {
		availability: FEATURE_AVAILABILITY.UNDER_CONSTRUCTION,
		permissions: {},
	},
	[FEATURE_KEY.WEB_PUSH]: {
		availability: FEATURE_AVAILABILITY.UNDER_CONSTRUCTION,
		permissions: {},
	},
	[FEATURE_KEY.DELIVERY_PANEL]: {
		availability: FEATURE_AVAILABILITY.ACTIVE,
		permissions: {
			[USER_ROLE.DRIVER]: ["read_assigned", "update_delivery_status"],
			[USER_ROLE.CONTRACTOR]: ["read_assigned"],
			[USER_ROLE.ADMIN]: ALL_ADMIN_ACTIONS,
			[USER_ROLE.MASTER_ADMIN]: ALL_ADMIN_ACTIONS,
		},
	},
	[FEATURE_KEY.NOTIFICATION_PREFERENCES]: {
		availability: FEATURE_AVAILABILITY.ACTIVE,
		permissions: {
			[USER_ROLE.CLIENT]: ["read_own", "update_own"],
			[USER_ROLE.DRIVER]: ["read_own", "update_own"],
			[USER_ROLE.CONTRACTOR]: ["read_own", "update_own"],
			[USER_ROLE.ADMIN]: ["read_own", "update_own"],
			[USER_ROLE.MASTER_ADMIN]: ["read_own", "update_own"],
		},
	},
};

function fromRecord(featureKey: FEATURE_KEY, record: FeatureAccess | null) {
	if (record) {
		return {
			featureKey,
			availability: record.availability,
			permissions: Object.fromEntries(
				record.permissions.map((permission) => [permission.role, permission.actions]),
			) as PermissionMap,
		};
	}
	return { featureKey, ...FEATURE_DEFAULTS[featureKey] };
}

export const featureAccessServices = {
	listDefinitions: () =>
		(Object.values(FEATURE_KEY) as FEATURE_KEY[]).map((featureKey) =>
			fromRecord(featureKey, null),
		),

	get: async (featureKey: FEATURE_KEY) => {
		const record = await FeatureAccessModel.findOne({ featureKey });
		return fromRecord(featureKey, record);
	},

	canAccess: async (role: USER_ROLE, featureKey: FEATURE_KEY, action: string) => {
		const feature = await featureAccessServices.get(featureKey);
		if (feature.availability !== FEATURE_AVAILABILITY.ACTIVE) return false;
		return feature.permissions[role]?.includes(action) ?? false;
	},

	assertAccess: async (role: USER_ROLE, featureKey: FEATURE_KEY, action: string) => {
		const feature = await featureAccessServices.get(featureKey);
		if (feature.availability !== FEATURE_AVAILABILITY.ACTIVE) {
			throw new Error("FEATURE-UNAVAILABLE");
		}
		if (!feature.permissions[role]?.includes(action)) {
			throw new Error("FEATURE-FORBIDDEN");
		}
		return true;
	},
};

export { FEATURE_DEFAULTS };
