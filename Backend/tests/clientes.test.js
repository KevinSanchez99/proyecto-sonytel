import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "../src/models/prisma.js";
import { limpiarBD, sesionAutenticada } from "./helpers.js";

let api;

beforeEach(async () => {
  await limpiarBD();
  api = await sesionAutenticada();
});
afterAll(() => prisma.$disconnect());

describe("clientes: CRUD", () => {
  it("crea, consulta, edita y elimina un cliente", async () => {
    const creado = await api
      .post("/api/clientes")
      .send({ nombre_completo: "Juan Pérez", telefono: "2262-555555" });
    expect(creado.status).toBe(201);
    expect(creado.body.nombre_completo).toBe("Juan Pérez");

    const id = creado.body.id;

    const lista = await api.get("/api/clientes");
    expect(lista.body).toHaveLength(1);

    const uno = await api.get(`/api/clientes/${id}`);
    expect(uno.body.telefono).toBe("2262-555555");

    const editado = await api.put(`/api/clientes/${id}`).send({ telefono: "2262-111111" });
    expect(editado.status).toBe(200);
    expect(editado.body.telefono).toBe("2262-111111");
    expect(editado.body.nombre_completo).toBe("Juan Pérez"); // lo demás no se toca

    await api.delete(`/api/clientes/${id}`).expect(204);
    await api.get(`/api/clientes/${id}`).expect(404);
  });

  it("devuelve 404 si el cliente no existe", async () => {
    const res = await api.get("/api/clientes/999");
    expect(res.status).toBe(404);
  });

  it("lista los clientes más nuevos primero", async () => {
    await api.post("/api/clientes").send({ nombre_completo: "Primero" });
    await api.post("/api/clientes").send({ nombre_completo: "Segundo" });

    const res = await api.get("/api/clientes");

    expect(res.body.map((c) => c.nombre_completo)).toEqual(["Segundo", "Primero"]);
  });
});

describe("clientes: validación de entrada", () => {
  it("descarta campos que no están en el schema (no se puede forzar el id)", async () => {
    const res = await api
      .post("/api/clientes")
      .send({ nombre_completo: "Cliente Prueba", id: 9999 });

    expect(res.status).toBe(201);
    expect(res.body.id).not.toBe(9999);
    expect(await prisma.cliente.findUnique({ where: { id: 9999 } })).toBeNull();
  });

  it("rechaza textos que superan el máximo permitido", async () => {
    const res = await api
      .post("/api/clientes")
      .send({ nombre_completo: "x".repeat(300) });

    expect(res.status).toBe(400);
    expect(res.body.errors[0].path).toBe("nombre_completo");
    expect(await prisma.cliente.count()).toBe(0);
  });

  it("rechaza tipos de dato incorrectos", async () => {
    const res = await api.post("/api/clientes").send({ telefono: 123456 });
    expect(res.status).toBe(400);
  });
});

describe("clientes: integridad con equipos", () => {
  it("no permite eliminar un cliente que tiene equipos (409)", async () => {
    const cliente = await prisma.cliente.create({ data: { nombre_completo: "Con equipo" } });
    await prisma.equipo.create({ data: { marca: "LG", cliente_id: cliente.id } });

    const res = await api.delete(`/api/clientes/${cliente.id}`);

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/equipos asociados/);
    expect(await prisma.cliente.count()).toBe(1);
  });
});
