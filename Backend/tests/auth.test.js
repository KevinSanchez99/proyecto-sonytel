import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import { prisma } from "../src/models/prisma.js";
import * as usuarioService from "../src/services/usuario.service.js";
import { limpiarBD, sesionAutenticada, cookieDe, USUARIO } from "./helpers.js";

beforeEach(limpiarBD);
afterAll(() => prisma.$disconnect());

describe("POST /api/auth/login", () => {
  it("inicia sesión y entrega cookies protegidas (httpOnly, SameSite, vencimiento)", async () => {
    await usuarioService.register(USUARIO);

    const res = await request(app).post("/api/auth/login").send(USUARIO);

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: expect.any(Number), username: USUARIO.username });
    expect(res.body.user).not.toHaveProperty("password");

    const acceso = cookieDe(res, "accessToken");
    const refresh = cookieDe(res, "refreshToken");
    for (const cookie of [acceso, refresh]) {
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=Strict");
    }
    expect(acceso).toContain("Max-Age=900"); // 15 minutos
    expect(refresh).toContain("Max-Age=604800"); // 7 días
  });

  it("rechaza una contraseña incorrecta", async () => {
    await usuarioService.register(USUARIO);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ ...USUARIO, password: "OtraClave999" });

    expect(res.status).toBe(401);
    expect(cookieDe(res, "accessToken")).toBeUndefined();
  });

  it("no revela si el usuario existe: mismo mensaje para usuario inexistente y clave incorrecta", async () => {
    await usuarioService.register(USUARIO);

    const claveMala = await request(app)
      .post("/api/auth/login")
      .send({ ...USUARIO, password: "OtraClave999" });
    const usuarioInexistente = await request(app)
      .post("/api/auth/login")
      .send({ username: "no_existe", password: "OtraClave999" });

    expect(claveMala.status).toBe(401);
    expect(usuarioInexistente.status).toBe(401);
    expect(usuarioInexistente.body.message).toBe(claveMala.body.message);
  });

  it("valida el formato del body", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: "admin", password: "123" });

    expect(res.status).toBe(400);
    expect(res.body.errors[0].path).toBe("password");
  });
});

describe("POST /api/auth/register", () => {
  it("no permite crear usuarios sin haber iniciado sesión", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "intruso", password: "Clave12345" });

    expect(res.status).toBe(401);
    expect(await prisma.usuario.count()).toBe(0);
  });

  it("rechaza contraseñas de menos de 8 caracteres", async () => {
    const agente = await sesionAutenticada();

    const res = await agente
      .post("/api/auth/register")
      .send({ username: "nuevo_usuario", password: "123" });

    expect(res.status).toBe(400);
  });

  it("crea el usuario sin pisar la sesión de quien lo creó", async () => {
    const agente = await sesionAutenticada();

    const res = await agente
      .post("/api/auth/register")
      .send({ username: "nuevo_usuario", password: "Clave12345" });

    expect(res.status).toBe(201);
    expect(res.body.user.username).toBe("nuevo_usuario");
    expect(res.body.user).not.toHaveProperty("password");
    expect(res.headers["set-cookie"]).toBeUndefined();

    // el usuario nuevo puede iniciar sesión por su cuenta
    await request(app)
      .post("/api/auth/login")
      .send({ username: "nuevo_usuario", password: "Clave12345" })
      .expect(200);
  });

  it("guarda la contraseña hasheada con bcrypt, nunca en texto plano", async () => {
    await usuarioService.register(USUARIO);

    const guardado = await prisma.usuario.findUnique({
      where: { username: USUARIO.username },
    });

    expect(guardado.password).not.toBe(USUARIO.password);
    expect(guardado.password).toMatch(/^\$2[aby]\$/);
  });

  it("rechaza un username que ya existe", async () => {
    const agente = await sesionAutenticada();

    const res = await agente
      .post("/api/auth/register")
      .send({ username: USUARIO.username, password: "Clave12345" });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/ya existe/);
  });
});

describe("protección de rutas", () => {
  it.each([
    ["get", "/api/clientes"],
    ["post", "/api/clientes"],
    ["get", "/api/equipos"],
    ["post", "/api/equipos"],
    ["get", "/api/dashboard"],
    ["get", "/api/fotos/equipo/1"],
    ["get", "/api/fotos/ver/cualquiera.png"],
    ["post", "/api/auth/verify"],
  ])("%s %s responde 401 sin sesión", async (metodo, ruta) => {
    const res = await request(app)[metodo](ruta);
    expect(res.status).toBe(401);
  });

  it("rechaza un token firmado con otra clave", async () => {
    const falso = jwt.sign({ id: 1 }, "otra-clave-cualquiera");

    const res = await request(app)
      .get("/api/clientes")
      .set("Cookie", `accessToken=${falso}`);

    expect(res.status).toBe(401);
  });

  it("rechaza un token vencido", async () => {
    await usuarioService.register(USUARIO);
    const vencido = jwt.sign(
      { id: 1, exp: Math.floor(Date.now() / 1000) - 60 },
      process.env.SECRET_JWT_KEY,
    );

    const res = await request(app)
      .get("/api/clientes")
      .set("Cookie", `accessToken=${vencido}`);

    expect(res.status).toBe(401);
  });

  it("POST /api/auth/verify devuelve el usuario de la sesión", async () => {
    const agente = await sesionAutenticada();

    const res = await agente.post("/api/auth/verify");

    expect(res.status).toBe(200);
    expect(res.body.username).toBe(USUARIO.username);
  });
});

describe("refresh y logout", () => {
  it("renueva el access token con un refresh token válido", async () => {
    const agente = await sesionAutenticada();

    const res = await agente.post("/api/auth/refresh");

    expect(res.status).toBe(200);
    expect(cookieDe(res, "accessToken")).toBeDefined();
  });

  it("rechaza el refresh sin cookie", async () => {
    const res = await request(app).post("/api/auth/refresh");
    expect(res.status).toBe(401);
  });

  it("después de cerrar sesión, el refresh token viejo deja de servir", async () => {
    await usuarioService.register(USUARIO);
    const login = await request(app).post("/api/auth/login").send(USUARIO);
    const refreshViejo = cookieDe(login, "refreshToken").split(";")[0];

    await request(app).post("/api/auth/logout").set("Cookie", refreshViejo).expect(200);

    const res = await request(app).post("/api/auth/refresh").set("Cookie", refreshViejo);
    expect(res.status).toBe(401);
  });

  it("un nuevo login invalida el refresh token anterior (sesión única por usuario)", async () => {
    await usuarioService.register(USUARIO);
    const primero = await request(app).post("/api/auth/login").send(USUARIO);
    const refreshPrimero = cookieDe(primero, "refreshToken").split(";")[0];

    // pasa más de un segundo para que el JWT nuevo sea distinto del anterior
    await new Promise((r) => setTimeout(r, 1100));
    await request(app).post("/api/auth/login").send(USUARIO).expect(200);

    const res = await request(app).post("/api/auth/refresh").set("Cookie", refreshPrimero);
    expect(res.status).toBe(401);
  });
});
