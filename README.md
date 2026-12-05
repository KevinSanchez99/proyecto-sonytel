# Sonytel · Sistema de gestión para taller de aires acondicionados

[![CI](https://github.com/KevinSanchez99/proyecto-sonytel/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KevinSanchez99/proyecto-sonytel/actions/workflows/ci.yml)

Aplicación web full stack para gestionar un taller de reparación de aires acondicionados: carga de clientes y equipos, seguimiento del estado de cada reparación, fotos del equipo, garantías, comprobante en PDF y un panel con métricas del negocio.

Fue desarrollado a partir de los requerimientos de un taller real.

<!--
  Agregá capturas de pantalla en docs/img/ y descomentá:

  ![Dashboard](docs/img/dashboard.png)
  ![Listado de equipos](docs/img/equipos.png)
-->

## Funcionalidades

- **Autenticación segura** con JWT (access + refresh token) en cookies `httpOnly`.
- **Clientes**: alta, edición, baja y búsqueda.
- **Equipos**: marca, modelo, nro. de serie, diagnóstico, reparación realizada, costo, nros. de condensador y evaporador, estado (`PENDIENTE`, `REPARADO`, `DEVUELTO`) y filtros.
- **Garantía**: el backend calcula los meses de garantía restantes de cada equipo.
- **Fotos por equipo**: hasta 10 por carga (JPG, PNG o WebP, máx. 5 MB c/u), comprimidas en el navegador antes de subir y servidas **solo a usuarios autenticados**.
- **Comprobante en PDF** por equipo, generado en el navegador.
- **Dashboard**: clientes y equipos del mes, tasa de éxito, marcas más frecuentes, ingresos y equipos "estancados" (pendientes hace más de 30 días).
- **Limpieza automática** (cron diario): elimina equipos con más de 3 años, junto con sus fotos y los clientes que quedaron sin equipos.
- **Modo oscuro**.

## Stack

| Capa | Tecnologías |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 4, TanStack Query, React Router, Axios, jsPDF |
| Backend | Node.js, Express 5, Prisma 7 (adapter `pg`), Zod, JWT, bcrypt, Multer, node-cron, Helmet |
| Base de datos | PostgreSQL 16 |
| Infraestructura | Docker, Docker Compose, nginx, GitHub Actions |
| Testing | Vitest, Supertest |

## Arquitectura

```mermaid
flowchart LR
    U[Navegador] --> W["Frontend<br/>React + Vite<br/>servido por nginx"]
    W -->|"REST/JSON<br/>cookies httpOnly"| A
    subgraph API ["API Express"]
        A["Middlewares<br/>Helmet, CORS, rate limit,<br/>verifyToken, Zod"] --> R[Routes] --> C[Controllers] --> S[Services]
    end
    S -->|"Prisma + pg"| DB[("PostgreSQL")]
    S -->|Multer| F[("uploads/<br/>volumen de fotos")]
    J["Job cron<br/>limpieza diaria"] --> DB
    J --> F
```

El backend sigue una **arquitectura en capas**: las rutas declaran qué middlewares aplican, los controllers manejan HTTP, los services contienen la lógica de negocio y el acceso a datos (Prisma), y los schemas de Zod validan la entrada.

### Flujo de autenticación

```mermaid
sequenceDiagram
    participant B as Navegador
    participant A as API
    participant DB as PostgreSQL
    B->>A: POST /api/auth/login
    A->>DB: Verifica la contraseña (bcrypt) y guarda el refresh token
    A-->>B: Set-Cookie accessToken (15 min) y refreshToken (7 días), httpOnly
    B->>A: GET /api/equipos (con cookie)
    A-->>B: 401 (access token vencido)
    B->>A: POST /api/auth/refresh
    A->>DB: Compara con el refresh token guardado
    A-->>B: Nuevo accessToken
    B->>A: Reintenta GET /api/equipos
    A-->>B: 200
```

El renovado es transparente para el usuario: un interceptor de Axios reintenta la petición original después de refrescar la sesión.

## Modelo de datos

```mermaid
erDiagram
    CLIENTE ||--o{ EQUIPO : tiene
    EQUIPO ||--o{ FOTOS : tiene

    CLIENTE {
        int id PK
        string dni_cuit
        string nombre_completo
        string telefono
        string direccion
        datetime fecha_creacion
    }
    EQUIPO {
        int id PK
        string marca
        string modelo
        string nro_serie
        string diagnostico
        string reparacion
        decimal costo
        string nro_condensador
        string nro_evaporador
        int meses_garantia
        string estado
        datetime fecha_ingreso
        int cliente_id FK
    }
    FOTOS {
        int id PK
        string content_type
        string original_name
        string path
        int equipo_id FK
    }
    USUARIO {
        int id PK
        string username UK
        string password
        string refreshToken
    }
```

Un cliente no se puede eliminar mientras tenga equipos (`onDelete: Restrict`). Al eliminar un equipo se eliminan sus fotos (`onDelete: Cascade`).

## Inicio rápido con Docker

Necesitás [Docker](https://docs.docker.com/get-docker/) con Docker Compose.

```bash
git clone https://github.com/KevinSanchez99/proyecto-sonytel
cd proyecto-sonytel

# 1. Configurar variables (en PowerShell: Copy-Item .env.example .env)
cp .env.example .env
# Editá .env y completá POSTGRES_PASSWORD y SECRET_JWT_KEY

# 2. Levantar todo (base de datos, API y frontend)
docker compose up --build

# 3. En otra terminal: crear el primer usuario
docker compose exec api node scripts/crear-usuario.js admin MiClaveSegura123
```

Después abrí **http://localhost:5173** e iniciá sesión con ese usuario. La API queda en `http://localhost:3000/api`.

Al iniciar, la API aplica automáticamente las migraciones de Prisma. Los datos viven en volúmenes de Docker (`pgdata` para la base y `uploads` para las fotos).

| Comando | Qué hace |
|---|---|
| `docker compose logs -f api` | Ver los logs de la API |
| `docker compose down` | Detener todo (los datos se conservan) |
| `docker compose down -v` | Detener y **borrar** base de datos y fotos |

> Abrí el frontend con `localhost`, no con `127.0.0.1`: son orígenes distintos para CORS y para las cookies `SameSite=Strict`.

## Desarrollo local (sin Docker)

Requisitos: Node.js 22 o superior, [pnpm](https://pnpm.io/) y PostgreSQL 16.

**Backend**

```bash
cd Backend
pnpm install                 # también genera el cliente de Prisma (postinstall)
cp .env.example .env         # completá DATABASE_URL y SECRET_JWT_KEY
pnpm exec prisma migrate deploy
node --env-file=.env scripts/crear-usuario.js admin MiClaveSegura123
pnpm run dev                 # http://localhost:3000
```

**Frontend**

```bash
cd Frontend
pnpm install
pnpm run dev                 # http://localhost:5173
```

## Variables de entorno

**Backend** (`Backend/.env`, o inyectadas por `docker-compose.yml`):

| Variable | Descripción | Por defecto |
|---|---|---|
| `DATABASE_URL` | URL de conexión a PostgreSQL | requerida |
| `SECRET_JWT_KEY` | Clave para firmar los JWT (usá una larga y aleatoria) | requerida |
| `SALT_ROUND` | Rondas de bcrypt | `10` |
| `PORT` | Puerto de la API | `3000` |
| `NODE_ENV` | `production` marca las cookies como `Secure` (requiere HTTPS) | `development` |
| `ALLOWED_ORIGINS` | Orígenes permitidos por CORS, separados por coma | `http://localhost:5173` |
| `UPLOADS_DIR` | Carpeta donde se guardan las fotos | `uploads/equipos` |
| `TEST_DATABASE_URL` | Base de datos exclusiva para tests (el nombre debe contener `test`) | solo para `pnpm test` |

**Frontend**: `VITE_API_URL` es la URL de la API tal como la ve el navegador (por defecto `http://localhost:3000/api`). Vite la incrusta al compilar.

**Docker Compose** (`.env` en la raíz): `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, además de las variables anteriores. Ver [`.env.example`](.env.example).

## API

Prefijo `/api`. Salvo `login`, `logout` y `refresh`, todos los endpoints requieren la cookie de sesión.

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/auth/login` | Inicia sesión (limitado a 5 intentos cada 15 minutos) |
| `POST` | `/auth/logout` | Cierra sesión |
| `POST` | `/auth/refresh` | Renueva el access token |
| `POST` | `/auth/verify` | Devuelve el usuario de la sesión actual |
| `POST` | `/auth/register` | Crea un usuario (solo usuarios ya autenticados) |
| `GET` `POST` | `/clientes` | Listar / crear clientes |
| `GET` `PUT` `DELETE` | `/clientes/:id` | Obtener / editar / eliminar un cliente |
| `GET` `POST` | `/equipos` | Listar / crear equipos |
| `GET` `PUT` `DELETE` | `/equipos/:id` | Obtener / editar / eliminar un equipo |
| `POST` | `/fotos/equipo/:equipoId` | Subir fotos (`multipart/form-data`, campo `imagenes`) |
| `GET` | `/fotos/equipo/:equipoId` | Listar las fotos de un equipo |
| `GET` | `/fotos/ver/:nombreArchivo` | Obtener una imagen (autenticado) |
| `DELETE` | `/fotos/:fotoId` | Eliminar una foto |
| `GET` | `/dashboard` | Métricas del negocio |

Ejemplo:

```bash
curl -c cookies.txt -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"MiClaveSegura123"}'

curl -b cookies.txt http://localhost:3000/api/dashboard
```

## Decisiones de seguridad

- **Registro cerrado**: crear usuarios requiere estar autenticado; el primero se crea con `scripts/crear-usuario.js`.
- **Sesión en cookies `httpOnly` + `SameSite=Strict`** (y `Secure` en producción) en lugar de `localStorage`, para que el JavaScript de la página no pueda leer los tokens.
- **Contraseñas con bcrypt**, mensaje de error genérico en el login y límite de intentos.
- **Validación de entrada con Zod**: los campos que no están en el schema se descartan antes de llegar a Prisma.
- **Imágenes protegidas**: no hay carpeta pública; se sirven por un endpoint autenticado que normaliza el nombre del archivo (`path.basename`) y restringe la ruta a `uploads/equipos` (`sendFile` con `root`), lo que evita *path traversal*.
- **Subidas acotadas**: límite de tamaño y de formato en Multer, con respuestas `400` (formato inválido) y `413` (archivo demasiado grande).
- **Cabeceras con Helmet**, **CORS con lista blanca** configurable por entorno y **manejo global de errores** que no expone detalles internos en los errores 5xx.
- **Contenedor sin privilegios**: la API corre con el usuario `node` y la base de datos no publica su puerto.

## Tests

Suite de integración (Vitest + Supertest) contra un PostgreSQL real: autenticación, validación,
permisos, subida de fotos, seguridad (CORS, path traversal, límite de intentos) y el job de limpieza.
Son **72 tests** con ~94 % de cobertura de líneas.

Los tests usan una base de datos **exclusiva** que se borra y se recrea en cada corrida. Su nombre debe
contener `test`: si no, la suite se niega a correr para no tocar datos reales.

```bash
# 1. Crear la base de tests (una sola vez)
psql -U postgres -c "CREATE DATABASE sonytel_test;"

# 2. Definir su URL en Backend/.env
#    TEST_DATABASE_URL="postgresql://usuario:contraseña@localhost:5432/sonytel_test"

# 3. Correr los tests
cd Backend
pnpm test             # una corrida
pnpm test:watch       # se vuelve a ejecutar al guardar
pnpm test:coverage    # con reporte de cobertura
```

### Integración continua

Cada push y cada pull request ejecutan [GitHub Actions](.github/workflows/ci.yml): los tests del backend
(con un PostgreSQL temporal), el lint y el build del frontend, y la construcción de las imágenes de Docker.

## Próximos pasos

- [x] Tests automatizados (Vitest + Supertest) y CI con GitHub Actions
- [ ] Documentación interactiva con Swagger / OpenAPI
- [ ] Validar los parámetros `:id` (hoy un id no numérico responde 500 en lugar de 400)
- [ ] Paginación en los listados e índices en `estado`, `fecha_ingreso` y `cliente_id`
- [ ] `estado` como `enum` de Prisma
- [ ] Guardar el refresh token hasheado
- [ ] Optimizar las consultas del dashboard (agrupar en lugar de consultas secuenciales)
- [ ] Migrar el backend a TypeScript

## Autor

Desarrollado por [@KevinSanchez99](https://github.com/KevinSanchez99).
