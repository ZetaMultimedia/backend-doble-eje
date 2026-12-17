// Shared helpers for kit compatibility (40 - endpoint/compatibility).
//
// Rules are defined with subcategory ids, never with products: a product is
// compatible with another one when an active kit rule includes both of their
// subcategories. That makes every rule symmetric: if A goes with B, B goes
// with A.

type IdLike = unknown;

// An ObjectId, a string or a populated document ({ _id, ... }) -> string id.
export function toId(value: IdLike): string | null {
	if (value === null || value === undefined) return null;
	if (typeof value === "object" && "_id" in (value as object)) {
		return String((value as { _id: unknown })._id);
	}
	return String(value);
}

export function toIds(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.map(toId).filter((id): id is string => Boolean(id));
}

// The subcategory a product competes in. Products without a subcategory fall
// back to their category, so old products keep working.
export function productSubcategoryId(product: {
	subcategory_id?: IdLike;
	category_id?: IdLike;
}): string | null {
	return toId(product.subcategory_id) ?? toId(product.category_id);
}

interface RuleLike {
	requiredSubcategoryIds?: unknown;
	allowedSubcategoryIds?: unknown;
	combinations?: unknown;
}

// Every subcategory a rule mentions (required, optional/allowed and the ones
// inside combinations).
export function ruleSubcategoryIds(rule: RuleLike | null | undefined): string[] {
	if (!rule) return [];
	const combinations = Array.isArray(rule.combinations) ? rule.combinations : [];
	const ids = [
		...toIds(rule.requiredSubcategoryIds),
		...toIds(rule.allowedSubcategoryIds),
		...combinations.flatMap((combination) =>
			toIds((combination as { subcategoryIds?: unknown })?.subcategoryIds),
		),
	];
	return [...new Set(ids)];
}
