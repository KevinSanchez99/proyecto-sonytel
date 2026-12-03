import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import clienteRoutes from "./routes/cliente.routes.js";
import equipoRoutes from "./routes/equipo.routes.js";
import { iniciarLimpiezaAutomatica } from "./jobs/limpieza.job.js";
import fotosRoutes from "./routes/fotos.routes.js";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { usuarioRoutes } from "./routes/usuario.routes.js";
import { verifyToken } from "./middlewares/verifyToken.js";
import dashboardRoutes from "./routes/dashboard.routes.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: function (origin, callback) {
      // Permitir Postman o requests sin Origin
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        const error = new Error("No permitido por CORS");
        error.status = 403;
        callback(error);
      }
    },
    credentials: true,
  }),
);
// Middlewares globales

app.use(express.json());
app.use(cookieParser());
app.use(helmet());

// Rutas Públicas (Auth)
app.use("/api/auth", usuarioRoutes);

// Rutas Protegidas
app.use("/api/clientes", verifyToken, clienteRoutes);
app.use("/api/equipos", verifyToken, equipoRoutes);
app.use("/api/fotos", verifyToken, fotosRoutes);
app.use("/api/dashboard", verifyToken, dashboardRoutes);

// Middleware de Manejo de Errores Global
app.use((err, req, res, next) => {
  console.error(err.stack);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    message: status >= 500 ? "Error interno del servidor" : err.message,
  });
});
iniciarLimpiezaAutomatica();

app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en http://0.0.0.0:${PORT}`);
});
