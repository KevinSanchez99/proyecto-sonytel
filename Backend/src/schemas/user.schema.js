import { z } from "zod";

export const loginSchema = z.object({
  username: z.string({
    required_error: "El username debe ser un string",
  }),
  password: z
    .string({
      required_error: "El password es requerido",
    })
    .min(6, {
      message: "La contraseña debe ser de al menos 6 caracteres",
    })
    .max(50),
});

export const registerSchema = z.object({
  username: z
    .string()
    .min(3, "El username debe tener al menos 3 caracteres")
    .max(50),
  password: z
    .string()
    .min(8, "La contraseña debe ser de al menos 8 caracteres")
    .max(50),
});
