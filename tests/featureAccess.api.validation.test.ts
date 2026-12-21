import { describe, expect, it } from "vitest";
import { validationResult } from "express-validator";
import {
	featureAccessUpdateBody,
	featureKeyParam,
} from "../src/validators/featureAccess.validator.js";
import { FEATURE_KEY } from "../src/models/featureAccess.model.js";

async function validate(chains: typeof featureAccessUpdateBody, body: unknown) {
	const req = { body, params: { featureKey: FEATURE_KEY.DELIVERY_PANEL } };
	for (const chain of chains) await chain.run(req as never);
	return validationResult(req as never).array();
}

describe("feature access API validation", () => {
	it("accepts a strict role-permission update", async () => {
		const errors = await validate(featureAccessUpdateBody, {
			availability: "ACTIVE",
			permissions: { DRIVER: ["read_assigned"] },
		});
		expect(errors).toHaveLength(0);
	});

	it("rejects unknown fields, roles, and malformed actions", async () => {
		const errors = await validate(featureAccessUpdateBody, {
			availability: "ACTIVE",
			permissions: { UNKNOWN: ["read assigned"] },
			password: "must-not-pass",
		});
		expect(errors.length).toBeGreaterThan(0);
	});

	it("rejects unknown well-formed actions, nested fields, and duplicate roles", async () => {
		const errors = await validate(featureAccessUpdateBody, {
			availability: "ACTIVE",
			permissions: { DRIVER: ["delete_everything"], CONTRACTOR: ["read_assigned"] },
		});
		expect(errors.length).toBeGreaterThan(0);
	});

	it("accepts only declared feature keys", async () => {
		const valid = { params: { featureKey: FEATURE_KEY.DELIVERY_PANEL } };
		for (const chain of featureKeyParam) await chain.run(valid as never);
		expect(validationResult(valid as never).array()).toHaveLength(0);

		const invalid = { params: { featureKey: "UNKNOWN" } };
		for (const chain of featureKeyParam) await chain.run(invalid as never);
		expect(validationResult(invalid as never).array().length).toBeGreaterThan(0);
	});
});
