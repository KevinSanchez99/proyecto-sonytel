import request from "supertest";
import app from "../src/app.js";
import { prisma } from "../src/models/prisma.js";
import * as usuarioService from "../src/services/usuario.service.js";

export const USUARIO = { username: "admin_test", password: "ClaveSegura123" };

// Vacía todas las tablas y reinicia los ids (cada test arranca de cero)
export async function limpiarBD() {
  await prisma.$executeRawUnsafe(
    "TRUNCATE TABLE fotos, equipo, cliente, usuario RESTART IDENTITY CASCADE",
  );
}

// Crea un usuario, inicia sesión y devuelve un "agente" de supertest
// que guarda las cookies y las envía en cada pedido, como haría un navegador.
export async function sesionAutenticada() {
  await usuarioService.register(USUARIO);
  const agente = request.agent(app);
  await agente.post("/api/auth/login").send(USUARIO).expect(200);
  return agente;
}

// Busca una cookie por nombre dentro de la cabecera Set-Cookie de una respuesta
export function cookieDe(res, nombre) {
  const cookies = res.headers["set-cookie"] ?? [];
  return cookies.find((c) => c.startsWith(`${nombre}=`));
}

// Un PNG válido de 1x1 píxel
export const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
