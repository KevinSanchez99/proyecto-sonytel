import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import app from "../src/app.js";
import { prisma } from "../src/models/prisma.js";
import { limpiarBD, sesionAutenticada, PNG_1X1 } from "./helpers.js";

let api;
let equipo;

// Archivo "secreto" ubicado JUSTO FUERA de la carpeta de fotos: es el objetivo del ataque
const SECRETO = path.join(os.tmpdir(), "sonytel-secreto.txt");

beforeAll(() => fs.writeFileSync(SECRETO, "DATOS-SECRETOS-DEL-SERVIDOR"));

beforeEach(async () => {
  await limpiarBD();
  api = await sesionAutenticada();
  equipo = await prisma.equipo.create({ data: { marca: "LG" } });
});
afterAll(async () => {
  fs.rmSync(SECRETO, { force: true });
  await prisma.$disconnect();
});

const subirPng = (agente = api, nombre = "foto.png") =>
  agente
    .post(`/api/fotos/equipo/${equipo.id}`)
    .attach("imagenes", PNG_1X1, { filename: nombre, contentType: "image/png" });

describe("fotos: subida", () => {
  it("guarda el archivo y registra la foto en la base", async () => {
    const res = await subirPng();

    expect(res.status).toBe(201);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].content_type).toBe("image/png");
    expect(res.body[0].equipo_id).toBe(equipo.id);
    expect(fs.existsSync(res.body[0].path)).toBe(true);

    const lista = await api.get(`/api/fotos/equipo/${equipo.id}`);
    expect(lista.body).toHaveLength(1);
  });

  it("acepta varias imágenes en un mismo pedido", async () => {
    const res = await api
      .post(`/api/fotos/equipo/${equipo.id}`)
      .attach("imagenes", PNG_1X1, { filename: "a.png", contentType: "image/png" })
      .attach("imagenes", PNG_1X1, { filename: "b.png", contentType: "image/png" });

    expect(res.status).toBe(201);
    expect(res.body).toHaveLength(2);
  });

  it("exige sesión para subir fotos", async () => {
    const res = await request(app)
      .post(`/api/fotos/equipo/${equipo.id}`)
      .attach("imagenes", PNG_1X1, { filename: "foto.png", contentType: "image/png" });

    expect(res.status).toBe(401);
    expect(await prisma.fotos.count()).toBe(0);
  });

  it("responde 400 si no se envía ninguna imagen", async () => {
    const res = await api.post(`/api/fotos/equipo/${equipo.id}`);
    expect(res.status).toBe(400);
  });

  it("rechaza archivos que no son imágenes (400)", async () => {
    const res = await api
      .post(`/api/fotos/equipo/${equipo.id}`)
      .attach("imagenes", Buffer.from("<script>alert(1)</script>"), {
        filename: "malicioso.html",
        contentType: "text/html",
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Formato no válido/);
    expect(await prisma.fotos.count()).toBe(0);
  });

  it("rechaza imágenes de más de 5 MB (413)", async () => {
    const res = await api
      .post(`/api/fotos/equipo/${equipo.id}`)
      .attach("imagenes", Buffer.alloc(5 * 1024 * 1024 + 1), {
        filename: "enorme.png",
        contentType: "image/png",
      });

    expect(res.status).toBe(413);
    expect(await prisma.fotos.count()).toBe(0);
  });
});

describe("fotos: acceso a las imágenes", () => {
  it("sirve la imagen a un usuario autenticado", async () => {
    const subida = await subirPng();
    const nombre = subida.body[0].path.split(/[\\/]/).pop();

    const res = await api.get(`/api/fotos/ver/${nombre}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
  });

  it("no sirve la imagen sin sesión", async () => {
    const subida = await subirPng();
    const nombre = subida.body[0].path.split(/[\\/]/).pop();

    const res = await request(app).get(`/api/fotos/ver/${nombre}`);

    expect(res.status).toBe(401);
  });

  it("responde 404 si la imagen no existe", async () => {
    const res = await api.get("/api/fotos/ver/no-existe.png");
    expect(res.status).toBe(404);
  });

  // Regresión del path traversal: antes era posible leer archivos fuera de la carpeta de fotos
  it.each([
    ["una vez codificado", "..%2Fsonytel-secreto.txt"],
    ["doblemente codificado", "..%252Fsonytel-secreto.txt"],
    ["varios niveles hacia arriba", "..%2F..%2F..%2Fsonytel-secreto.txt"],
    ["con ruta absoluta", "%2Fetc%2Fpasswd"],
  ])("no permite salir de la carpeta de fotos (%s)", async (_, intento) => {
    const res = await api.get(`/api/fotos/ver/${intento}`);

    expect(res.status).toBe(404);
    expect(res.text).not.toContain("DATOS-SECRETOS");
    expect(res.text).not.toContain("root:");
  });
});

describe("fotos: baja", () => {
  it("al eliminar una foto se borran el registro y el archivo físico", async () => {
    const subida = await subirPng();
    const { id, path } = subida.body[0];

    await api.delete(`/api/fotos/${id}`).expect(200);

    expect(await prisma.fotos.count()).toBe(0);
    expect(fs.existsSync(path)).toBe(false);
  });
});
