import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";

// Se ejecuta UNA vez antes de todos los tests:
// deja la base de test vacía y con el esquema de las migraciones de Prisma.
export default async function setup() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");

    const dirMigraciones = path.resolve("prisma/migrations");
    const carpetas = fs
      .readdirSync(dirMigraciones, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort(); // el nombre empieza con la fecha: orden cronológico

    for (const carpeta of carpetas) {
      const sql = fs.readFileSync(
        path.join(dirMigraciones, carpeta, "migration.sql"),
        "utf8",
      );
      await client.query(sql);
    }
  } finally {
    await client.end();
  }

  // Carpeta temporal para las fotos de los tests (vacía en cada corrida)
  const uploads = path.join(os.tmpdir(), "sonytel-test-uploads");
  fs.rmSync(uploads, { recursive: true, force: true });
  fs.mkdirSync(uploads, { recursive: true });
}
