FROM node:24-slim

# openssl: lo necesita el motor de Prisma. pnpm: la misma versión que usa el proyecto.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@11.2.2

WORKDIR /app

# 1) Dependencias (capa cacheable: solo se rehace si cambian estos archivos)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
# El postinstall ejecuta `prisma generate`, que necesita que DATABASE_URL exista
# para leer la config. Este valor es de relleno: no se conecta a nada durante el build.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" pnpm install --frozen-lockfile

# 2) Código de la aplicación
COPY . .

# Carpeta de fotos: el volumen de Docker hereda este dueño al montarse
RUN mkdir -p uploads/equipos && chown -R node:node uploads

USER node
EXPOSE 3000

# Aplica las migraciones pendientes y arranca la API.
# `exec` hace que Node reciba las señales de Docker (docker stop apaga limpio).
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node src/index.js"]
