# ---- Etapa 1: compilar con Vite ----
FROM node:24-slim AS build

RUN npm install -g pnpm@11.2.2

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Vite incrusta esta URL en el JavaScript al compilar (no se puede cambiar en runtime)
ARG VITE_API_URL=http://localhost:3000/api
ENV VITE_API_URL=$VITE_API_URL
RUN pnpm run build

# ---- Etapa 2: servir los archivos estáticos con nginx ----
FROM nginx:stable-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
