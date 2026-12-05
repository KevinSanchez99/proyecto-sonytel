import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma } from "../src/models/prisma.js";
import { ejecutarLimpieza } from "../src/jobs/limpieza.job.js";
import { limpiarBD } from "./helpers.js";

const AÑO = 365 * 24 * 60 * 60 * 1000;
const haceAños = (n) => new Date(Date.now() - n * AÑO);

beforeEach(async () => {
  await limpiarBD();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => prisma.$disconnect());

describe("job de limpieza automática", () => {
  it("elimina equipos de más de 3 años con sus fotos (registro y archivo)", async () => {
    const archivo = path.join(os.tmpdir(), "sonytel-test-uploads", "foto-vieja.png");
    fs.writeFileSync(archivo, "contenido");

    const cliente = await prisma.cliente.create({
      data: { nombre_completo: "Viejo", fecha_creacion: haceAños(4) },
    });
    const equipo = await prisma.equipo.create({
      data: { marca: "LG", fecha_ingreso: haceAños(4), cliente_id: cliente.id },
    });
    await prisma.fotos.create({
      data: { equipo_id: equipo.id, original_name: "foto-vieja.png", path: archivo },
    });

    await ejecutarLimpieza();

    expect(await prisma.equipo.count()).toBe(0);
    expect(await prisma.fotos.count()).toBe(0);
    expect(fs.existsSync(archivo)).toBe(false);
  });

  it("conserva los equipos recientes y sus clientes", async () => {
    const cliente = await prisma.cliente.create({ data: { nombre_completo: "Activo" } });
    await prisma.equipo.create({
      data: { marca: "LG", fecha_ingreso: haceAños(1), cliente_id: cliente.id },
    });

    await ejecutarLimpieza();

    expect(await prisma.equipo.count()).toBe(1);
    expect(await prisma.cliente.count()).toBe(1);
  });

  // Regresión de un bug real: antes se borraban TODOS los clientes sin equipos,
  // incluso uno recién cargado que todavía no tenía su primer equipo.
  it("NO borra clientes nuevos que todavía no tienen equipos", async () => {
    await prisma.cliente.create({ data: { nombre_completo: "Recién cargado" } });
    // Hace falta al menos un equipo viejo para que el job llegue a limpiar clientes
    await prisma.equipo.create({ data: { marca: "LG", fecha_ingreso: haceAños(4) } });

    await ejecutarLimpieza();

    const clientes = await prisma.cliente.findMany();
    expect(clientes.map((c) => c.nombre_completo)).toEqual(["Recién cargado"]);
  });

  it("sí borra clientes antiguos que quedaron sin equipos", async () => {
    await prisma.cliente.create({
      data: { nombre_completo: "Huérfano viejo", fecha_creacion: haceAños(4) },
    });
    await prisma.equipo.create({ data: { marca: "LG", fecha_ingreso: haceAños(4) } });

    await ejecutarLimpieza();

    expect(await prisma.cliente.count()).toBe(0);
  });
});
