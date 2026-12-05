import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import request from "supertest";
import app from "../src/app.js";
import { prisma } from "../src/models/prisma.js";
import { limpiarBD, sesionAutenticada } from "./helpers.js";

beforeEach(limpiarBD);
afterAll(() => prisma.$disconnect());

describe("CORS", () => {
  it("permite el origen configurado y habilita cookies", async () => {
    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Origin", "http://localhost:5173");

    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("rechaza orígenes no permitidos con 403", async () => {
    const res = await request(app)
      .get("/api/clientes")
      .set("Origin", "http://sitio-malicioso.com");

    expect(res.status).toBe(403);
    expect(res.body.message).toBe("No permitido por CORS");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("acepta pedidos sin Origin (Postman, curl)", async () => {
    const res = await request(app).get("/api/clientes");
    expect(res.status).toBe(401); // llegó a la API: lo frena la autenticación, no CORS
  });
});

describe("manejo de errores", () => {
  it("no expone detalles internos cuando algo falla en el servidor", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    const api = await sesionAutenticada();

    // un id que no es un número hace fallar a Prisma
    const res = await api.get("/api/clientes/abc");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Error interno del servidor" });
    expect(JSON.stringify(res.body)).not.toMatch(/prisma|invalid|select|where/i);
    expect(consola).toHaveBeenCalled(); // el detalle sí queda en el log del servidor
    consola.mockRestore();
  });

  it("responde 400 ante un JSON mal formado", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{esto no es json");

    expect(res.status).toBe(400);
  });
});

describe("cabeceras de seguridad (Helmet)", () => {
  it("incluye las cabeceras de protección básicas", async () => {
    const res = await request(app).get("/api/clientes");

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
    expect(res.headers["content-security-policy"]).toBeDefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
