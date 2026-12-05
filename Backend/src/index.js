import "dotenv/config";
import app from "./app.js";
import { iniciarLimpiezaAutomatica } from "./jobs/limpieza.job.js";

const PORT = process.env.PORT || 3000;

iniciarLimpiezaAutomatica();

app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en http://0.0.0.0:${PORT}`);
});
