import "dotenv/config"; // carga Backend/.env (ahí va TEST_DATABASE_URL)
import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

const testDbUrl = process.env.TEST_DATABASE_URL;

if (!testDbUrl) {
  throw new Error(
    "Falta TEST_DATABASE_URL. Creá una base vacía para tests (por ejemplo sonytel_test) " +
      "y definí su URL en Backend/.env. Mirá .env.example.",
  );
}

// Freno de seguridad: los tests BORRAN todo el contenido de la base.
// Nunca deben apuntar a la base de desarrollo.
if (!/test/i.test(new URL(testDbUrl).pathname)) {
  throw new Error(
    'El nombre de la base en TEST_DATABASE_URL debe contener "test" ' +
      "para evitar borrar datos reales.",
  );
}

// Tanto globalSetup como los workers de los tests leen DATABASE_URL
process.env.DATABASE_URL = testDbUrl;

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: "./tests/globalSetup.js",
    // Todos los archivos comparten la misma base: se ejecutan de a uno
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: "test",
      SECRET_JWT_KEY: "clave-solo-para-tests-no-usar-en-produccion",
      SALT_ROUND: "4", // bcrypt rápido: en tests no importa la fortaleza
      DISABLE_RATE_LIMIT: "true",
      ALLOWED_ORIGINS: "http://localhost:5173",
      // Las fotos de los tests van a una carpeta temporal, nunca a uploads/ real
      UPLOADS_DIR: path.join(os.tmpdir(), "sonytel-test-uploads"),
    },
    coverage: {
      provider: "v8",
      include: ["src/**/*.js"],
      exclude: ["src/index.js"],
      reporter: ["text", "html"],
    },
  },
});
