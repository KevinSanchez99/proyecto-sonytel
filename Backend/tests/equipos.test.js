import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../src/models/prisma.js";
import { limpiarBD, sesionAutenticada } from "./helpers.js";

let api;
let cliente;

const DIAS = 24 * 60 * 60 * 1000;
const haceDias = (n) => new Date(Date.now() - n * DIAS);

beforeEach(async () => {
  await limpiarBD();
  api = await sesionAutenticada();
  cliente = await prisma.cliente.create({ data: { nombre_completo: "Cliente Test" } });
});
afterAll(() => prisma.$disconnect());

describe("equipos: alta y consulta", () => {
  it("crea un equipo asociado a un cliente, con estado PENDIENTE por defecto", async () => {
    const res = await api.post("/api/equipos").send({
      marca: "LG",
      modelo: "Dual Inverter",
      diagnostico: "No enfría",
      costo: 45000,
      cliente_id: cliente.id,
    });

    expect(res.status).toBe(201);
    expect(res.body.estado).toBe("PENDIENTE");
    expect(Number(res.body.costo)).toBe(45000);
    expect(res.body.cliente_id).toBe(cliente.id);
  });

  it("el detalle incluye al cliente y sus fotos", async () => {
    const creado = await api.post("/api/equipos").send({ marca: "Samsung", cliente_id: cliente.id });

    const res = await api.get(`/api/equipos/${creado.body.id}`);

    expect(res.status).toBe(200);
    expect(res.body.cliente.nombre_completo).toBe("Cliente Test");
    expect(res.body.fotos).toEqual([]);
  });

  it("devuelve 404 si el equipo no existe", async () => {
    const res = await api.get("/api/equipos/999");
    expect(res.status).toBe(404);
  });
});

describe("equipos: validación de entrada", () => {
  it.each([
    ["estado inválido", { estado: "ROTO" }],
    ["costo negativo", { costo: -100 }],
    ["cliente_id negativo", { cliente_id: -1 }],
    ["meses de garantía negativos", { meses_garantia: -3 }],
    ["costo como texto", { costo: "gratis" }],
  ])("rechaza %s", async (_, body) => {
    const res = await api.post("/api/equipos").send({ marca: "LG", ...body });

    expect(res.status).toBe(400);
    expect(await prisma.equipo.count()).toBe(0);
  });

  it("al editar, ignora campos que no se pueden modificar (fecha_ingreso)", async () => {
    const original = await prisma.equipo.create({
      data: { marca: "LG", fecha_ingreso: haceDias(10), cliente_id: cliente.id },
    });

    const res = await api
      .put(`/api/equipos/${original.id}`)
      .send({ estado: "REPARADO", fecha_ingreso: "2000-01-01T00:00:00.000Z" });

    expect(res.status).toBe(200);
    const guardado = await prisma.equipo.findUnique({ where: { id: original.id } });
    expect(guardado.estado).toBe("REPARADO");
    expect(guardado.fecha_ingreso.getTime()).toBe(original.fecha_ingreso.getTime());
  });

  it("rechaza editar con un estado inválido", async () => {
    const equipo = await prisma.equipo.create({ data: { marca: "LG" } });

    const res = await api.put(`/api/equipos/${equipo.id}`).send({ estado: "ROTO" });

    expect(res.status).toBe(400);
  });
});

describe("equipos: garantía", () => {
  it("calcula los meses de garantía restantes", async () => {
    await api.post("/api/equipos").send({ marca: "LG", meses_garantia: 12, cliente_id: cliente.id });

    const res = await api.get("/api/equipos");

    // 12 meses desde hoy; se tolera 1 de diferencia por los fines de mes
    expect(res.body[0].meses_garantia_restantes).toBeGreaterThanOrEqual(11);
    expect(res.body[0].meses_garantia_restantes).toBeLessThanOrEqual(12);
  });

  it("da 0 si la garantía ya venció", async () => {
    await prisma.equipo.create({
      data: { marca: "LG", meses_garantia: 6, fecha_ingreso: haceDias(400) },
    });

    const res = await api.get("/api/equipos");

    expect(res.body[0].meses_garantia_restantes).toBe(0);
  });

  it("da 0 si el equipo no tiene garantía", async () => {
    await prisma.equipo.create({ data: { marca: "LG" } });

    const res = await api.get("/api/equipos");

    expect(res.body[0].meses_garantia_restantes).toBe(0);
  });
});

describe("equipos: baja", () => {
  it("al eliminar un equipo también se eliminan sus fotos", async () => {
    const equipo = await prisma.equipo.create({ data: { marca: "LG" } });
    await prisma.fotos.create({
      data: { equipo_id: equipo.id, original_name: "a.png", path: "no-existe/a.png" },
    });

    await api.delete(`/api/equipos/${equipo.id}`).expect(204);

    expect(await prisma.equipo.count()).toBe(0);
    expect(await prisma.fotos.count()).toBe(0);
  });
});

describe("dashboard", () => {
  it("sin datos devuelve todo en cero", async () => {
    await prisma.cliente.deleteMany(); // el beforeEach crea uno
    const res = await api.get("/api/dashboard");

    expect(res.status).toBe(200);
    expect(res.body.clientes.totales).toBe(0);
    expect(res.body.equipos.totales).toBe(0);
    expect(res.body.tasaExito.historica).toBe(0);
  });

  it("calcula totales, tasa de éxito, ingresos y equipos estancados", async () => {
    await prisma.equipo.createMany({
      data: [
        { marca: "LG", estado: "REPARADO", costo: 1000 },
        { marca: "LG", estado: "REPARADO", costo: 2000 },
        { marca: "Samsung", estado: "DEVUELTO" },
        { marca: "BGH", estado: "PENDIENTE", fecha_ingreso: haceDias(40) }, // estancado
        { marca: "BGH", estado: "PENDIENTE" }, // pendiente reciente
      ],
    });

    const { body } = await api.get("/api/dashboard").expect(200);

    expect(body.clientes.totales).toBe(1);
    expect(body.equipos.totales).toBe(5);
    expect(body.equipos.reparadosTotales).toBe(2);
    expect(body.equipos.devueltosTotales).toBe(1);
    expect(body.equipos.pendientesTotales).toBe(2);
    expect(body.equipos.estancados).toBe(1);
    // tasa de éxito = reparados / (reparados + devueltos) = 2/3
    expect(body.tasaExito.historica).toBe(67);
    expect(body.finanzas.gananciasTotales).toBe(3000);
    expect(body.topMarcas[0]).toEqual({ marca: "LG", cantidad: 2 });
  });
});
