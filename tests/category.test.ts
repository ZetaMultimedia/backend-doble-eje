import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { USER_ROLE } from "../src/models/user.model.js";

type App = Parameters<typeof request>[0];
let app: App;
let CategoryModel: typeof import("../src/models/category.model").CategoryModel;
let ProductModel: typeof import("../src/models/product.model").ProductModel;
let UserModel: typeof import("../src/models/user.model").UserModel;
let runPendingDeletionMaintenance: typeof import("../src/services/pendingDeletionMaintenance.service").runPendingDeletionMaintenance;

let memoryServer: { stop: () => Promise<boolean> } | undefined;
let adminToken: string;
let clientToken: string;
let adminId: Types.ObjectId;

const BASE = "/api/categories";
const ADMIN_PASSWORD = "Admin123!";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

function signToken(id: Types.ObjectId) {
  return jwt.sign({ id }, process.env.JWT_KEY as string);
}

async function createProductIn(categoryId: Types.ObjectId | string) {
  return await ProductModel.create({
    name: "Taladro",
    description: "Taladro percutor",
    price: 1000,
    currency: "ARS",
    stock: 5,
    active: true,
    category_id: categoryId,
    createdBy_id: adminId,
  });
}

beforeAll(async () => {
  process.env.JWT_KEY = "test-secret";

    if (process.env.TEST_MONGO_URI) {
    process.env.MONGO_URI = process.env.TEST_MONGO_URI;
  } else {
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    const server = await MongoMemoryServer.create({
      instance: { launchTimeout: 60_000 },
    });
    memoryServer = server;
    process.env.MONGO_URI = server.getUri("category-tests");
  }

  ({ CategoryModel } = await import("../src/models/category.model"));
  ({ ProductModel } = await import("../src/models/product.model"));
  ({ UserModel } = await import("../src/models/user.model"));
  ({ runPendingDeletionMaintenance } = await import("../src/services/pendingDeletionMaintenance.service"));
  app = (await import("../src/app")).default;

  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();

  await CategoryModel.syncIndexes();
}, 600_000);

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
  await memoryServer?.stop();
}, 600_000);

beforeEach(async () => {
  await Promise.all([
    CategoryModel.deleteMany({}),
    ProductModel.deleteMany({}),
    UserModel.deleteMany({}),
  ]);
  const admin = await UserModel.create({
    firstName: "Ada",
    lastName: "Admin",
    email: "admin@test.com",
     passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
    role: USER_ROLE.ADMIN,
    isActive: true,
  });
  const client = await UserModel.create({
    firstName: "Carlos",
    lastName: "Cliente",
    email: "client@test.com",
    passwordHash: "hash",
    role: USER_ROLE.CLIENT,
    isActive: true,
  });
  adminId = admin._id;
  adminToken = signToken(admin._id);
  clientToken = signToken(client._id);
});

describe("Permisos en endpoints de escritura", () => {
  const someId = new Types.ObjectId().toString();
  const writes = [
    { name: "POST /", send: (r: request.Agent) => r.post(BASE).send({ name: "Taladro" }) },
    { name: "PATCH /:id", send: (r: request.Agent) => r.patch(`${BASE}/${someId}`).send({ name: "Taladro" }) },
    { name: "DELETE /:id", send: (r: request.Agent) => r.delete(`${BASE}/${someId}`) },
  ];

  for (const write of writes) {
    it(`${write.name} sin sesión devuelve 401`, async () => {
      const res = await write.send(request.agent(app));
      expect(res.status).toBe(401);
      expect(res.body.message).toBeTypeOf("string");
    });

    it(`${write.name} con token inválido devuelve 401`, async () => {
      const agent = request.agent(app).set(auth("token-falso"));
      const res = await write.send(agent);
      expect(res.status).toBe(401);
    });

    it(`${write.name} con rol CLIENT devuelve 403`, async () => {
      const agent = request.agent(app).set(auth(clientToken));
      const res = await write.send(agent);
      expect(res.status).toBe(403);
    });
  }

  it("un CLIENT no crea nada aunque el body sea válido", async () => {
    await request(app).post(BASE).set(auth(clientToken)).send({ name: "taladro" });
    expect(await CategoryModel.countDocuments()).toBe(0);
  });
});

describe("GET /api/categories", () => {
  beforeEach(async () => {
    await CategoryModel.create([
      { name: "Zapatos", description: "Calzado", isActive: true },
      { name: "Abrigos", description: "Invierno", isActive: true },
      { name: "Outlet", description: "Oculta", isActive: false },
    ]);
  });

  it("es público y devuelve solo las activas, ordenadas por nombre", async () => {
    const res = await request(app).get(BASE);
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { name: string }) => c.name)).toEqual([
      "Abrigos",
      "Zapatos",
    ]);
  });

  it("un CLIENT también ve solo las activas, aunque pida includeInactive", async () => {
    const res = await request(app)
      .get(`${BASE}?includeInactive=true`)
      .set(auth(clientToken));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });

  it("un visitante sin token no puede ver inactivas con includeInactive", async () => {
    const res = await request(app).get(`${BASE}?includeInactive=true`);
    expect(res.body.data).toHaveLength(2);
  });

  it("un Admin ve todas con includeInactive=true", async () => {
    const res = await request(app)
      .get(`${BASE}?includeInactive=true`)
      .set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(3);
  });

  it("un Admin sin includeInactive ve solo las activas", async () => {
    const res = await request(app).get(BASE).set(auth(adminToken));
    expect(res.body.data).toHaveLength(2);
  });

  it("devuelve 400 si includeInactive no es booleano", async () => {
    const res = await request(app).get(`${BASE}?includeInactive=quizas`);
    expect(res.status).toBe(400);
  });

  it("devuelve lista vacía (200) si no hay categorías activas", async () => {
    await CategoryModel.updateMany({}, { isActive: false });
    const res = await request(app).get(BASE);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });
});

describe("GET /api/categories/:id", () => {
  it("devuelve el detalle de una categoría activa sin sesión", async () => {
    const category = await CategoryModel.create({ name: "Taladro", description: "Prendas" });
    const res = await request(app).get(`${BASE}/${category._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      _id: String(category._id),
      name: "Taladro",
      description: "Prendas",
      isActive: true,
    });
  });

  it("una categoría inactiva es 404 para el público y para un CLIENT", async () => {
    const category = await CategoryModel.create({ name: "Oculta", isActive: false });
    const anon = await request(app).get(`${BASE}/${category._id}`);
    const client = await request(app)
      .get(`${BASE}/${category._id}`)
      .set(auth(clientToken));
    expect(anon.status).toBe(404);
    expect(client.status).toBe(404);
  });

  it("un Admin sí puede ver una categoría inactiva", async () => {
    const category = await CategoryModel.create({ name: "Oculta", isActive: false });
    const res = await request(app)
      .get(`${BASE}/${category._id}`)
      .set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
  });

  it("devuelve 404 si no existe", async () => {
    const res = await request(app).get(`${BASE}/${new Types.ObjectId()}`);
    expect(res.status).toBe(404);
  });

  it("devuelve 400 si el id no es un ObjectId", async () => {
    const res = await request(app).get(`${BASE}/abc`);
    expect(res.status).toBe(400);
    expect(res.body.errors[0].path).toBe("id");
  });
});

describe("POST /api/categories", () => {
  it("crea la categoría (201) con isActive true por defecto", async () => {
    const res = await request(app)
      .post(BASE)
      .set(auth(adminToken))
      .send({ name: "Taladro", description: "Taladro percutor" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: "Taladro",
      description: "Taladro percutor",
      isActive: true,
    });
    expect(await CategoryModel.countDocuments()).toBe(1);
  });

  it("permite crearla inactiva y sin descripción", async () => {
    const res = await request(app)
      .post(BASE)
      .set(auth(adminToken))
      .send({ name: "Borrador", isActive: false });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ isActive: false, description: "" });
  });

  it("recorta los espacios del nombre", async () => {
    const res = await request(app)
      .post(BASE)
      .set(auth(adminToken))
      .send({ name: "   Taladro   " });
    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe("Taladro");
  });

  it("acepta nombres largos como 'Electrodomésticos'", async () => {
    const res = await request(app)
      .post(BASE)
      .set(auth(adminToken))
      .send({ name: "Electrodomésticos" });
    expect(res.status).toBe(201);
  });

  it("ignora campos que no corresponden (_id, createdAt)", async () => {
    const forcedId = new Types.ObjectId().toString();
    const res = await request(app)
      .post(BASE)
      .set(auth(adminToken))
      .send({ _id: forcedId, name: "Taladro", createdAt: "2000-01-01" });
    expect(res.status).toBe(201);
    expect(res.body.data._id).not.toBe(forcedId);
    expect(res.body.data.createdAt).not.toContain("2000");
  });

  const invalidBodies: Array<[string, unknown, string]> = [
    ["sin name", {}, "name"],
    ["name vacío", { name: "" }, "name"],
    ["name solo espacios", { name: "    " }, "name"],
    ["name de 1 carácter", { name: "a" }, "name"],
    ["name de más de 50 caracteres", { name: "a".repeat(51) }, "name"],
    ["name que no es texto", { name: 123 }, "name"],
    ["description que no es texto", { name: "Taladro", description: 5 }, "description"],
    ["description demasiado larga", { name: "Taladro", description: "x".repeat(256) }, "description"],
    ["isActive que no es booleano", { name: "Taladro", isActive: "si" }, "isActive"],
  ];
  for (const [title, body, field] of invalidBodies) {
    it(`devuelve 400 con ${title}`, async () => {
      const res = await request(app).post(BASE).set(auth(adminToken)).send(body as object);
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Datos inválidos");
      expect(
        res.body.errors.some((e: { path: string }) => e.path === field),
      ).toBe(true);
      expect(await CategoryModel.countDocuments()).toBe(0);
    });
  }

  it("devuelve 409 si el nombre ya existe", async () => {
    await CategoryModel.create({ name: "Taladro" });
    const res = await request(app).post(BASE).set(auth(adminToken)).send({ name: "Taladro" });
    expect(res.status).toBe(409);
    expect(await CategoryModel.countDocuments()).toBe(1);
  });

  it("devuelve 409 aunque cambien mayúsculas, tildes o espacios", async () => {
    await CategoryModel.create({ name: "Electrónica" });
    for (const name of ["electrónica", "ELECTRONICA", "  Electronica "]) {
      const res = await request(app).post(BASE).set(auth(adminToken)).send({ name });
      expect(res.status, name).toBe(409);
    }
  });

  it("dos creaciones simultáneas con el mismo nombre: una 201 y otra 409", async () => {
    const send = () =>
      request(app).post(BASE).set(auth(adminToken)).send({ name: "Carrera" });
    const results = await Promise.all([send(), send(), send()]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409]);
    expect(await CategoryModel.countDocuments()).toBe(1);
  });

  it("una categoría inactiva también bloquea el nombre", async () => {
    await CategoryModel.create({ name: "Taladro", isActive: false });
    const res = await request(app).post(BASE).set(auth(adminToken)).send({ name: "Taladro" });
    expect(res.status).toBe(409);
  });
});

describe("PATCH /api/categories/:id", () => {
  it("actualiza los campos enviados y devuelve la categoría", async () => {
    const category = await CategoryModel.create({ name: "Taladro", description: "Rojo" });
    const res = await request(app)
      .patch(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ description: "Nueva", isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      name: "Taladro",
      description: "Nueva",
      isActive: false,
    });
    const saved = await CategoryModel.findById(category._id);
    expect(saved?.isActive).toBe(false);
  });

  it("puede reactivar una categoría inactiva", async () => {
    const category = await CategoryModel.create({ name: "Taladro", isActive: false });
    const res = await request(app)
      .patch(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ isActive: true });
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(true);
  });

  it("permite renombrar a su mismo nombre cambiando mayúsculas", async () => {
    const category = await CategoryModel.create({ name: "taladro" });
    const res = await request(app)
      .patch(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ name: "Taladro" });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Taladro");
  });

  it("devuelve 409 si el nuevo nombre lo usa otra categoría", async () => {
    await CategoryModel.create({ name: "Taladro" });
    const other = await CategoryModel.create({ name: "Mecha para pared" });
    const res = await request(app)
      .patch(`${BASE}/${other._id}`)
      .set(auth(adminToken))
      .send({ name: "Taladro" });
    expect(res.status).toBe(409);
    expect((await CategoryModel.findById(other._id))?.name).toBe("Mecha para pared");
  });

  it("ignora campos que no corresponden (_id)", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    const res = await request(app)
      .patch(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ _id: new Types.ObjectId().toString(), description: "ok" });
    expect(res.status).toBe(200);
    expect(res.body.data._id).toBe(String(category._id));
  });

  it("devuelve 404 si no existe", async () => {
    const res = await request(app)
      .patch(`${BASE}/${new Types.ObjectId()}`)
      .set(auth(adminToken))
      .send({ name: "Taladro" });
    expect(res.status).toBe(404);
  });

  it("devuelve 400 si el id no es válido", async () => {
    const res = await request(app)
      .patch(`${BASE}/abc`)
      .set(auth(adminToken))
      .send({ name: "Taladro" });
    expect(res.status).toBe(400);
  });

  it("devuelve 400 si el body no trae ningún campo editable", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    const empty = await request(app)
      .patch(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({});
    const unknown = await request(app)
      .patch(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ foo: "bar" });
    expect(empty.status).toBe(400);
    expect(unknown.status).toBe(400);
  });

  it("devuelve 400 con datos inválidos y no modifica nada", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    const res = await request(app)
      .patch(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ name: "a", isActive: "no" });
    expect(res.status).toBe(400);
    expect((await CategoryModel.findById(category._id))?.name).toBe("Taladro");
  });
});

describe("DELETE /api/categories/:id", () => {
  it("elimina una categoría sin productos", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    const res = await request(app)
      .delete(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
    expect(await CategoryModel.findById(category._id)).toBeNull();
  });

  it("rechaza una contraseña incorrecta", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    const res = await request(app)
      .delete(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ password: "Wrong123!" });
    expect(res.status).toBe(403);
    expect(await CategoryModel.findById(category._id)).not.toBeNull();
  });

  it("devuelve 404 si no existe", async () => {
    const res = await request(app)
      .delete(`${BASE}/${new Types.ObjectId()}`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(res.status).toBe(404);
  });

  it("devuelve 400 si el id no es válido", async () => {
    const res = await request(app)
      .delete(`${BASE}/abc`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(res.status).toBe(400);
  });

  it("oculta y programa la categoría si tiene productos", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    await createProductIn(category._id);
    const res = await request(app)
      .delete(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(res.status).toBe(202);
    expect(res.body.message).toContain("pendiente");
    const pending = await CategoryModel.findById(category._id);
    expect(pending).not.toBeNull();
    expect(pending?.isActive).toBe(false);
    expect(pending?.pendingDeletion).toBe(true);
  });

  it("programa la eliminación aunque los productos estén inactivos", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    const product = await createProductIn(category._id);
    await ProductModel.updateOne({ _id: product._id }, { active: false });
    const res = await request(app)
      .delete(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(res.status).toBe(202);
  });

  it("solo cuenta los productos de esa categoría", async () => {
    const withProducts = await CategoryModel.create({ name: "Taladro" });
    const empty = await CategoryModel.create({ name: "Vacía" });
    await createProductIn(withProducts._id);
    const res = await request(app)
      .delete(`${BASE}/${empty._id}`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
  });

  it("alternativa al borrado: desactivar la categoría con productos funciona", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    await createProductIn(category._id);
    const res = await request(app)
      .patch(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ isActive: false });
    expect(res.status).toBe(200);
    const list = await request(app).get(BASE);
    expect(list.body.data).toEqual([]);
  });

  it("se puede eliminar una vez que se borraron sus productos", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    await createProductIn(category._id);
    await ProductModel.deleteMany({});
    const res = await request(app)
      .delete(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
  });

  it("mantenimiento elimina una categoría pendiente solo cuando ya no tiene referencias", async () => {
    const category = await CategoryModel.create({ name: "Taladro" });
    const product = await createProductIn(category._id);
    const queued = await request(app)
      .delete(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(queued.status).toBe(202);

    await ProductModel.deleteOne({ _id: product._id });
    await CategoryModel.updateOne(
      { _id: category._id },
      { pendingDeletionRequestedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    );

    const result = await runPendingDeletionMaintenance();
    expect(result).toMatchObject({ scanned: 1, deleted: 1, retained: 0 });
    expect(await CategoryModel.findById(category._id)).toBeNull();
  });

  it("mantenimiento en dry-run informa sin eliminar", async () => {
    const category = await CategoryModel.create({ name: "Dry run" });
    const product = await createProductIn(category._id);
    const queued = await request(app)
      .delete(`${BASE}/${category._id}`)
      .set(auth(adminToken))
      .send({ password: ADMIN_PASSWORD });
    expect(queued.status).toBe(202);
    await ProductModel.deleteOne({ _id: product._id });
    await CategoryModel.updateOne(
      { _id: category._id },
      { pendingDeletionRequestedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    );

    const previous = process.env.PENDING_DELETION_MAINTENANCE_DRY_RUN;
    process.env.PENDING_DELETION_MAINTENANCE_DRY_RUN = "true";
    try {
      const result = await runPendingDeletionMaintenance();
      expect(result).toMatchObject({ scanned: 1, deleted: 0, retained: 0, wouldDelete: 1, dryRun: true });
      expect(await CategoryModel.findById(category._id)).not.toBeNull();
    } finally {
      if (previous === undefined) delete process.env.PENDING_DELETION_MAINTENANCE_DRY_RUN;
      else process.env.PENDING_DELETION_MAINTENANCE_DRY_RUN = previous;
    }
  });
});
