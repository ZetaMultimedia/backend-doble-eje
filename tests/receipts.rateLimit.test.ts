import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { png } from "./helpers/receiptFixtures.js";

// Archivo aparte para que los límites bajos no afecten a los demás tests de comprobantes.
// La capa de datos está mockeada: solo se prueba el limitador.
const store = vi.hoisted(() => ({ users: [] as { _id: string; email: string; role: string; isActive: boolean }[] }));

vi.mock("../src/config/connectDb.js", () => ({
	connectDB: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../src/services/user.service.js", () => ({
	userServices: { findById: async (id: string) => store.users.find((user) => user._id === id) ?? null },
}));
vi.mock("../src/services/receipt.service.js", () => ({
	receiptServices: {
		findContext: async () => ({
			ownerId: "e".repeat(24),
			status: "PENDING",
			paymentStatus: "PENDING",
			uploads: 0,
		}),
	},
}));
vi.mock("../src/services/receiptStorage.service.js", () => ({
	receiptStorage: { upload: vi.fn(), fetch: vi.fn(), remove: vi.fn() },
}));

process.env.JWT_SECRET = "test-secret";
process.env.RECEIPT_WRITE_RATE_LIMIT_MAX = "2";
process.env.RECEIPT_READ_RATE_LIMIT_MAX = "2";

const { default: app } = await import("../src/app.js");
const { USER_ROLE } = await import("../src/models/user.model.js");
const { signAccessToken } = await import("../src/utils/token.js");

function login(letter: string) {
	const id = letter.repeat(24);
	store.users.push({ _id: id, email: `${letter}@test.com`, role: USER_ROLE.CLIENT, isActive: true });
	return `access_token=${signAccessToken({ id, role: USER_ROLE.CLIENT }).token}`;
}

const orderId = "b".repeat(24);

describe("receipt rate limits", () => {
	it("answers 429 after too many uploads from the same user, even if they are rejected", async () => {
		const cookie = login("a");
		const send = () =>
			request(app)
				.post(`/api/orders/${orderId}/receipt`)
				.set("Cookie", cookie)
				.attach("receipt", png, { filename: "x.png", contentType: "image/png" });

		// El pedido es de otra persona, así que cada subida se rechaza (403) y igual
		// cuenta para el límite.
		expect((await send()).status).toBe(403);
		expect((await send()).status).toBe(403);
		const blocked = await send();
		expect(blocked.status).toBe(429);
		expect(blocked.body.message).toBe(
			"Demasiadas operaciones con comprobantes. Probá de nuevo en unos minutos.",
		);
	});

	it("counts each user on their own", async () => {
		const first = login("c");
		const second = login("d");
		const ask = (cookie: string) =>
			request(app).get(`/api/orders/${orderId}/receipt`).set("Cookie", cookie);

		await ask(first);
		await ask(first);
		expect((await ask(first)).status).toBe(429);
		expect((await ask(second)).status).not.toBe(429);
	});
});