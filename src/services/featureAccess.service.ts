import {
	FEATURE_AVAILABILITY,
	FEATURE_ACTIONS,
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
	[FEATURE_KEY.FEATURE_ROLE_PERMISSIONS]: {
		availability: FEATURE_AVAILABILITY.ACTIVE,
		permissions: { [USER_ROLE.MASTER_ADMIN]: ["manage"] },
	},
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

function assertFeatureKey(featureKey: unknown): asserts featureKey is FEATURE_KEY {
	if (!Object.values(FEATURE_KEY).includes(featureKey as FEATURE_KEY)) {
		throw new Error("FEATURE-PERMISSION-INVALID");
	}
}

function assertUpdatePayload(
	featureKey: unknown,
	changes: unknown,
): asserts changes is {
	availability: FEATURE_AVAILABILITY;
	permissions: PermissionMap;
} {
	assertFeatureKey(featureKey);
	if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
		throw new Error("FEATURE-PERMISSION-INVALID");
	}
	const candidate = changes as Record<string, unknown>;
	if (
		Object.keys(candidate).some((key) => !["availability", "permissions"].includes(key)) ||
		!Object.values(FEATURE_AVAILABILITY).includes(candidate.availability as FEATURE_AVAILABILITY) ||
		!candidate.permissions ||
		typeof candidate.permissions !== "object" ||
		Array.isArray(candidate.permissions)
	) {
		throw new Error("FEATURE-PERMISSION-INVALID");
	}

	const permissions = candidate.permissions as Record<string, unknown>;
	const allowedActions = FEATURE_ACTIONS[featureKey];
	const roles = new Set<string>();
	for (const [role, actions] of Object.entries(permissions)) {
		if (
			!Object.values(USER_ROLE).includes(role as USER_ROLE) ||
			roles.has(role) ||
			!Array.isArray(actions) ||
			actions.some((action) => typeof action !== "string" || !allowedActions.includes(action))
		) {
			throw new Error("FEATURE-PERMISSION-INVALID");
		}
		roles.add(role);
	}
}

export const featureAccessServices = {
	listDefinitions: async () => {
		const records = await FeatureAccessModel.find({});
		const byKey = new Map(records.map((record) => [record.featureKey, record]));
		return (Object.values(FEATURE_KEY) as FEATURE_KEY[]).map((featureKey) =>
			fromRecord(featureKey, byKey.get(featureKey) ?? null),
		);
	},

	get: async (featureKey: FEATURE_KEY) => {
		assertFeatureKey(featureKey);
		const record = await FeatureAccessModel.findOne({ featureKey });
		return fromRecord(featureKey, record);
	},

	update: async (
		featureKey: FEATURE_KEY,
		changes: {
			availability: FEATURE_AVAILABILITY;
			permissions: PermissionMap;
		},
	) => {
		assertUpdatePayload(featureKey, changes);
		const allowedActions = FEATURE_ACTIONS[featureKey];
		const roles = new Set<string>();
		for (const [role, actions] of Object.entries(changes.permissions)) {
			if (!Object.values(USER_ROLE).includes(role as USER_ROLE) || roles.has(role)) {
				throw new Error("FEATURE-PERMISSION-INVALID");
			}
			roles.add(role);
			if (actions.some((action) => !allowedActions.includes(action))) {
				throw new Error("FEATURE-PERMISSION-INVALID");
			}
		}
		if (
			featureKey === FEATURE_KEY.FEATURE_ROLE_PERMISSIONS &&
			(changes.availability !== FEATURE_AVAILABILITY.ACTIVE ||
				!changes.permissions[USER_ROLE.MASTER_ADMIN]?.includes("manage"))
		) {
			throw new Error("FEATURE-PERMISSION-LOCKOUT");
		}
		const permissions = Object.entries(changes.permissions).map(([role, actions]) => ({
			role,
			actions,
		}));
		const record = await FeatureAccessModel.findOneAndUpdate(
			{ featureKey },
			{ $set: { availability: changes.availability, permissions } },
			{ returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true },
		);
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

export { FEATURE_DEFAULTS, type PermissionMap };
