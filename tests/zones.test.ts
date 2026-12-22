import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Real MongoDB (mongodb-memory-server, like the category tests): the zone
// lookup uses $geoIntersects and a 2dsphere index, which mocks cannot check.
type App = Parameters<typeof request>[0];
let app: App;
let ZoneModel: typeof import("../src/models/zone.model").ZoneModel;
let UserModel: typeof import("../src/models/user.model").UserModel;
let USER_ROLE: typeof import("../src/models/user.model").USER_ROLE;
let signAccessToken: typeof import("../src/utils/token").signAccessToken;
let memoryServer: { stop: () => Promise<boolean> } | undefined;

const BASE = "/api/zones";
const ADMIN_PASSWORD = "Admin123!";

// Rectangles around San Miguel de Tucumán, as [lng, lat] (GeoJSON order).
// Leaflet gives open rings, so these are not closed on purpose.
function rectangle(west: number, south: number, east: number, north: number) {
	return {
		type: "Polygon",
		coordinates: [
			[
				[west, south],
				[east, south],
				[east, north],
				[west, north],
			],
		],
	};
}

const CENTRO = rectangle(-65.23, -26.84, -65.2, -26.81);
const GRAN_SAN_MIGUEL = rectangle(-65.3, -26.9, -65.15, -26.75);
const YERBA_BUENA = rectangle(-65.33, -26.83, -65.31, -26.79);

const POINT_IN_CENTRO = { lng: -65.215, lat: -26.825 };
const POINT_IN_GRAN = { lng: -65.17, lat: -26.88 };
const POINT_OUTSIDE = { lng: -65.0, lat: -26.5 };

let sessions: Record<"admin" | "master" | "client", string>;

async function createUser(role: string, email: string) {
	const user = await UserModel.create({
		firstName: "Test",
		lastName: "User",
		email,
		passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
		role,
		isActive: true,
	});
	const { token } = signAccessToken({ id: String(user._id), role: role as never });
	return `access_token=${token}`;
}

async function createZone(body: object, cookie = sessions.admin) {
	return await request(app).post(BASE).set("Cookie", cookie).send(body);
}

const lookup = (point: { lng: number; lat: number }) =>
	request(app).get(`${BASE}/lookup`).query({ lat: point.lat, lng: point.lng });

beforeAll(async () => {
	process.env.JWT_SECRET = "test-secret";
	process.env.JWT_EXPIRES_IN = "1h";
	if (process.env.TEST_MONGO_URI) {
		process.env.MONGO_URI = process.env.TEST_MONGO_URI;
	} else {
		const { MongoMemoryServer } = await import("mongodb-memory-server");
		const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
		memoryServer = server;
		process.env.MONGO_URI = server.getUri("zone-tests");
	}

	({ ZoneModel } = await import("../src/models/zone.model"));
	({ UserModel, USER_ROLE } = await import("../src/models/user.model"));
	({ signAccessToken } = await import("../src/utils/token"));
	app = (await import("../src/app")).default;

	await mongoose.connect(process.env.MONGO_URI);
	await mongoose.connection.dropDatabase();
	await ZoneModel.syncIndexes();
	await UserModel.syncIndexes();

	sessions = {
		admin: await createUser(USER_ROLE.ADMIN, "admin@test.com"),
		master: await createUser(USER_ROLE.MASTER_ADMIN, "master@test.com"),
		client: await createUser(USER_ROLE.CLIENT, "client@test.com"),
	};
}, 120_000);

beforeEach(async () => {
	await ZoneModel.deleteMany({});
});

afterAll(async () => {
	await mongoose.disconnect();
	await memoryServer?.stop();
});

describe("POST /api/zones", () => {
	it("creates a zone: closes the ring, sorts the days and computes the area", async () => {
		const res = await createZone({
			name: "Centro",
			area: CENTRO,
			deliveryDays: [5, 1, 3],
			color: "#1E90FF",
		});

		expect(res.status).toBe(201);
		expect(res.body).toMatchObject({
			name: "Centro",
			deliveryDays: [1, 3, 5],
			color: "#1E90FF",
			active: true,
			description: "",
		});
		const ring = res.body.area.coordinates[0];
		expect(ring).toHaveLength(5);
		expect(ring[0]).toEqual(ring[4]);
		// About 3 km x 3.3 km.
		expect(res.body.areaKm2).toBeGreaterThan(8);
		expect(res.body.areaKm2).toBeLessThan(12);
	});

	it("only lets Admin and Master Admin create zones", async () => {
		const body = { name: "Centro", area: CENTRO, deliveryDays: [1] };
		expect((await request(app).post(BASE).send(body)).status).toBe(401);
		expect((await createZone(body, sessions.client)).status).toBe(403);
		expect((await createZone(body, sessions.master)).status).toBe(201);
	});

	it("validates name, area, days and color", async () => {
		const res = await createZone({
			name: "C",
			area: { type: "Point", coordinates: [-65.2, -26.8] },
			deliveryDays: [7],
			color: "rojo",
		});
		expect(res.status).toBe(400);
		const fields = res.body.errors.map((error: { field: string }) => error.field);
		expect(fields).toEqual(expect.arrayContaining(["name", "area", "deliveryDays", "color"]));

		const outOfRange = await createZone({
			name: "Fuera",
			area: rectangle(-200, -26.9, -65.2, -26.8),
			deliveryDays: [1],
		});
		expect(outOfRange.status).toBe(400);

		const twoPoints = await createZone({
			name: "Linea",
			area: { type: "Polygon", coordinates: [[[-65.2, -26.8], [-65.1, -26.7]]] },
			deliveryDays: [1],
		});
		expect(twoPoints.status).toBe(400);

		const repeatedDays = await createZone({ name: "Dias", area: CENTRO, deliveryDays: [1, 1] });
		expect(repeatedDays.status).toBe(400);
	});

	it("rejects a polygon whose edges cross each other", async () => {
		const bowTie = {
			type: "Polygon",
			coordinates: [
				[
					[-65.25, -26.85],
					[-65.2, -26.8],
					[-65.2, -26.85],
					[-65.25, -26.8],
				],
			],
		};
		const res = await createZone({ name: "Moño", area: bowTie, deliveryDays: [2] });

		expect(res.status).toBe(400);
		expect(res.body.errors[0]).toMatchObject({ field: "area" });
		expect(await ZoneModel.countDocuments()).toBe(0);
	});

	it("rejects a repeated name, ignoring case", async () => {
		await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1] });
		const res = await createZone({ name: "centro", area: YERBA_BUENA, deliveryDays: [2] });
		expect(res.status).toBe(409);
	});
});

describe("GET /api/zones/lookup", () => {
	beforeEach(async () => {
		await createZone({ name: "Gran San Miguel", area: GRAN_SAN_MIGUEL, deliveryDays: [2, 4] });
		await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1, 3, 5] });
	});

	it("returns the smallest zone that contains the point", async () => {
		const centro = await lookup(POINT_IN_CENTRO);
		expect(centro.status).toBe(200);
		expect(centro.body.zone).toMatchObject({ name: "Centro", deliveryDays: [1, 3, 5] });

		const gran = await lookup(POINT_IN_GRAN);
		expect(gran.body.zone.name).toBe("Gran San Miguel");
	});

	it("returns null outside every zone", async () => {
		const res = await lookup(POINT_OUTSIDE);
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ zone: null });
	});

	it("ignores inactive zones", async () => {
		await ZoneModel.updateOne({ name: "Centro" }, { active: false });
		const res = await lookup(POINT_IN_CENTRO);
		expect(res.body.zone.name).toBe("Gran San Miguel");
	});

	it("does not expose internal fields", async () => {
		const res = await lookup(POINT_IN_CENTRO);
		expect(Object.keys(res.body.zone).sort()).toEqual(
			["_id", "area", "color", "deliveryDays", "description", "name"].sort(),
		);
	});

	it("validates the coordinates", async () => {
		expect((await request(app).get(`${BASE}/lookup`).query({ lng: -65.2 })).status).toBe(400);
		expect((await request(app).get(`${BASE}/lookup`).query({ lat: 120, lng: -65.2 })).status).toBe(400);
	});
});

describe("GET /api/zones", () => {
	beforeEach(async () => {
		await createZone({ name: "Yerba Buena", area: YERBA_BUENA, deliveryDays: [6] });
		await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1], active: false });
	});

	it("shows only active zones, without internal fields, to the public", async () => {
		const res = await request(app).get(BASE).query({ includeInactive: true });
		expect(res.status).toBe(200);
		expect(res.body.map((zone: { name: string }) => zone.name)).toEqual(["Yerba Buena"]);
		expect(res.body[0].active).toBeUndefined();
		expect(res.body[0].areaKm2).toBeUndefined();
	});

	it("lets admins include the inactive zones, sorted by name", async () => {
		const res = await request(app)
			.get(BASE)
			.query({ includeInactive: true })
			.set("Cookie", sessions.admin);
		expect(res.body.map((zone: { name: string }) => zone.name)).toEqual(["Centro", "Yerba Buena"]);
		expect(res.body[0].active).toBe(false);

		const clientRes = await request(app)
			.get(BASE)
			.query({ includeInactive: true })
			.set("Cookie", sessions.client);
		expect(clientRes.body).toHaveLength(1);
	});

	it("still answers with an expired or invalid cookie", async () => {
		const res = await request(app).get(BASE).set("Cookie", "access_token=not-valid");
		expect(res.status).toBe(200);
	});
});

describe("GET, PATCH and DELETE /api/zones/:id", () => {
	it("gets a zone only as admin, with 404 and 400 when needed", async () => {
		const created = await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1] });
		const id = created.body._id;

		expect((await request(app).get(`${BASE}/${id}`)).status).toBe(401);
		expect((await request(app).get(`${BASE}/${id}`).set("Cookie", sessions.client)).status).toBe(403);
		const found = await request(app).get(`${BASE}/${id}`).set("Cookie", sessions.admin);
		expect(found.status).toBe(200);
		expect(found.body.areaKm2).toBeGreaterThan(0);

		const missing = await request(app)
			.get(`${BASE}/${new mongoose.Types.ObjectId()}`)
			.set("Cookie", sessions.admin);
		expect(missing.status).toBe(404);
		expect((await request(app).get(`${BASE}/no-es-id`).set("Cookie", sessions.admin)).status).toBe(400);
	});

	it("updates days and area, recomputing the surface and the lookup", async () => {
		const created = await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1] });
		const before = created.body.areaKm2;

		const res = await request(app)
			.patch(`${BASE}/${created.body._id}`)
			.set("Cookie", sessions.admin)
			.send({ deliveryDays: [4, 2], area: GRAN_SAN_MIGUEL });

		expect(res.status).toBe(200);
		expect(res.body.deliveryDays).toEqual([2, 4]);
		expect(res.body.areaKm2).toBeGreaterThan(before);
		expect((await lookup(POINT_IN_GRAN)).body.zone.name).toBe("Centro");
	});

	it("deactivates and reactivates a zone", async () => {
		const created = await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1] });
		const url = `${BASE}/${created.body._id}`;

		await request(app).patch(url).set("Cookie", sessions.admin).send({ active: false });
		expect((await lookup(POINT_IN_CENTRO)).body.zone).toBeNull();

		await request(app).patch(url).set("Cookie", sessions.admin).send({ active: true });
		expect((await lookup(POINT_IN_CENTRO)).body.zone.name).toBe("Centro");
	});

	it("rejects an empty or invalid update, a taken name and a crossed area", async () => {
		const centro = await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1] });
		await createZone({ name: "Yerba Buena", area: YERBA_BUENA, deliveryDays: [6] });
		const url = `${BASE}/${centro.body._id}`;

		expect((await request(app).patch(url).set("Cookie", sessions.admin).send({})).status).toBe(400);
		expect(
			(await request(app).patch(url).set("Cookie", sessions.admin).send({ active: "si" })).status,
		).toBe(400);
		expect(
			(await request(app).patch(url).set("Cookie", sessions.admin).send({ name: "YERBA BUENA" })).status,
		).toBe(409);
		const crossed = await request(app)
			.patch(url)
			.set("Cookie", sessions.admin)
			.send({
				area: {
					type: "Polygon",
					coordinates: [[[-65.25, -26.85], [-65.2, -26.8], [-65.2, -26.85], [-65.25, -26.8]]],
				},
			});
		expect(crossed.status).toBe(400);
		expect((await request(app).patch(url).set("Cookie", sessions.client).send({ active: false })).status).toBe(
			403,
		);
	});

	it("deletes a zone", async () => {
		const created = await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1] });
		const url = `${BASE}/${created.body._id}`;

		expect((await request(app).delete(url).set("Cookie", sessions.client)).status).toBe(403);
		const res = await request(app).delete(url).set("Cookie", sessions.admin).send({ password: ADMIN_PASSWORD });
		expect(res.status).toBe(200);
		expect(await ZoneModel.countDocuments()).toBe(0);
		expect(
			(await request(app).delete(url).set("Cookie", sessions.admin).send({ password: ADMIN_PASSWORD })).status,
		).toBe(404);
	});

	it("hides a zone with order references and marks it for maintenance", async () => {
		const { OrderModel } = await import("../src/models/order.model");
		const created = await createZone({ name: "Centro", area: CENTRO, deliveryDays: [1] });
		await OrderModel.create({
			user_id: new mongoose.Types.ObjectId(),
			items: [],
			currency: "ARS",
			delivery_zone_id: created.body._id,
			total: 1000,
			payment_method: "CASH",
			status: "PAID",
		});

		const response = await request(app)
			.delete(`${BASE}/${created.body._id}`)
			.set("Cookie", sessions.admin)
			.send({ password: ADMIN_PASSWORD });
		expect(response.status).toBe(202);
		const pending = await ZoneModel.findById(created.body._id);
		expect(pending?.active).toBe(false);
		expect(pending?.pendingDeletion).toBe(true);
	});
});
