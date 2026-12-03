import * as usuarioService from "../src/services/usuario.service.js";

const [username, password] = process.argv.slice(2);

if (!username || !password) {
  console.error(
    "Uso: node --env-file=.env scripts/crear-usuario.js <usuario> <contraseña>",
  );
  process.exit(1);
}

try {
  const user = await usuarioService.register({ username, password });
  console.log(`Usuario creado: ${user.username} (id ${user.id})`);
  process.exit(0);
} catch (error) {
  console.error("Error:", error.message);
  process.exit(1);
}
