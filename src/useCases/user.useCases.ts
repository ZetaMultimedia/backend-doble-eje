import { userServices } from "../services/user.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

function parsePositiveInt(
	value: unknown,
	fallback: number,
	field: "page" | "limit",
): number {
	if (value === undefined || value === "") return fallback;
	if (typeof value !== "string" && typeof value !== "number") {
		throw new Error("INVALID-PAGINATION");
	}
	const raw = String(value).trim();
	if (!/^\d+$/.test(raw)) throw new Error("INVALID-PAGINATION");
	const parsed = Number(raw);
	if (!Number.isInteger(parsed) || parsed < 1) {
		throw new Error("INVALID-PAGINATION");
	}
	if (field === "limit" && parsed > MAX_LIMIT) {
		throw new Error("INVALID-PAGINATION");
	}
	return parsed;
}

export const userUseCases = {
	list: async (query: { page?: unknown; limit?: unknown }) => {
		const page = parsePositiveInt(query.page, DEFAULT_PAGE, "page");
		const limit = parsePositiveInt(query.limit, DEFAULT_LIMIT, "limit");

		const { users, total } = await userServices.list(page, limit);
		const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

		return {
			users,
			pagination: {
				page,
				limit,
				total,
				totalPages,
			},
		};
	},
};

export { MAX_LIMIT };
