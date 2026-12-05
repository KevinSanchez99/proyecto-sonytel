import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import app from "../src/app.js";
import { prisma } from "../src/models/prisma.js";

// En el resto de los tests el límite está desactivado; acá lo activamos a propósito.
beforeAll(() => {
  process.env.DISABLE_RATE_LIMIT = "false";
});
afterAll(async () => {
  process.env.DISABLE_RATE_LIMIT = "true";
  await prisma.$disconnect();
});

describe("límite de intentos de login", () => {
  it("bloquea la IP después de 5 intentos (429)", async () => {
    const intento = () =>
      request(app)
        .post("/api/auth/login")
        .send({ username: "admin", password: "ClaveIncorrecta1" });

    for (let i = 0; i < 5; i++) {
      const res = await intento();
      expect(res.status).toBe(401); // credenciales mal, pero todavía permitido
    }

    const bloqueado = await intento();
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.body.message).toMatch(/Demasiados intentos/);
  });
});
