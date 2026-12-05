import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import clienteRoutes from "./routes/cliente.routes.js";
import equipoRoutes from "./routes/equipo.routes.js";
import fotosRoutes from "./routes/fotos.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import { usuarioRoutes } from "./routes/usuario.routes.js";
import { verifyToken } from "./middlewares/verifyToken.js";

const app = express();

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
  let status = err.status || err.statusCode || 500;
  let message = err.message;

  // Errores de Multer (subida de archivos): son culpa del cliente, no del servidor
  if (err.name === "MulterError") {
    status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "La imagen supera el tamaño máximo de 5 MB"
        : "Error al procesar los archivos enviados";
  }

  // El detalle de los errores internos queda en el log, nunca en la respuesta
  if (status >= 500) console.error(err.stack);

  res.status(status).json({
    message: status >= 500 ? "Error interno del servidor" : message,
  });
});

export default app;
