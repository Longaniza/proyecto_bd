# Proyecto BD

- `app/` — API con FastAPI
- `frontend/` — SPA con React + Vite que inicia sesión con Spotify (ver [frontend/README.md](frontend/README.md))

## Ejecutar todo

Primero la base de datos (MySQL 8 en Docker, ver [Base de datos](#base-de-datos-mysql-8-en-docker)).
Después, en dos terminales (en otra computadora, ver
[Correr en otra computadora](#correr-en-otra-computadora)):

```bash
# 1. API → http://127.0.0.1:8000  (docs en /docs)
python3 -m venv venv              # solo la primera vez (Python 3.12 o más nueva)
source venv/bin/activate
pip install -r requirements.txt
fastapi dev app/main.py --host 127.0.0.1
```

```bash
# 2. Frontend → http://127.0.0.1:5173
cd frontend
npm install
npm run dev
```

## Correr en otra computadora

### 1. Programas

| Programa | Para qué | Versión |
|---|---|---|
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Servidor MySQL 8.4 | Reciente; debe estar abierto |
| Python | Backend (FastAPI) | 3.12 o más nueva |
| Node.js (incluye npm) | Frontend (React + Vite 8) | 22 o más nueva |
| Git | Copiar el proyecto | Opcional (también sirve un `.zip`) |

### 2. Copiar el proyecto (sin lo que es de cada equipo)

No se copian: `venv/` ni `frontend/node_modules/` (se generan al instalar),
ni `.env` ni `frontend/.env.local` (contraseñas y configuración propias). Con
Git ya quedan fuera por el `.gitignore`.

### 3. Archivos de configuración

```bash
cp .env.example .env                         # cambia las dos contraseñas
cp frontend/.env.example frontend/.env.local # llena VITE_SPOTIFY_CLIENT_ID
```

- En `.env`, `MYSQL_PASSWORD` y la contraseña dentro de `DATABASE_URL` deben ser la misma.
- En `frontend/.env.local`, `VITE_SPOTIFY_REDIRECT_URI` (`http://127.0.0.1:5173/callback`)
  y `VITE_API_URL` (`http://127.0.0.1:8000`) se dejan igual.

### 4. Spotify

Hay dos opciones:

- **Usar la app de Spotify existente:** pedir su Client ID. Como está en modo
  desarrollo, el dueño debe agregar el correo de la cuenta de Spotify de la
  nueva persona en [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard)
  (usuarios de la app); si no, Spotify no le deja iniciar sesión.
- **Crear una app propia** en ese mismo panel, con la Redirect URI
  `http://127.0.0.1:5173/callback`, y usar su Client ID.

La Redirect URI funciona en cualquier computadora porque usa `127.0.0.1`.

### 5. Levantar todo

Antes de empezar:

- Los pasos 3 y 4 ya deben estar hechos: sin `.env` el backend no arranca.
- Los puertos 3307, 8000 y 5173 deben estar libres.
- Cada bloque va en su propia terminal, abierta en la raíz del proyecto. El
  backend y el frontend se quedan corriendo: no pegues el siguiente bloque en
  la misma terminal.

Desde la raíz del proyecto:

```bash
# Base de datos: la primera vez carga app/db/schema.sql con los datos iniciales
docker build -f docker/mysql/Dockerfile -t proyecto-bd-mysql .
docker run -d --name proyecto-bd-mysql --env-file .env \
  -p 127.0.0.1:3307:3306 -v proyecto_bd_mysql:/var/lib/mysql \
  --restart unless-stopped proyecto-bd-mysql
```

La primera vez, MySQL tarda unos 20 segundos en cargar el script. Para saber
cuándo está listo: `docker logs proyecto-bd-mysql` debe mostrar
`MySQL init process done`. Si el contenedor ya existe (por ejemplo, al
repetir estos pasos), en lugar de `docker run` usa `docker start proyecto-bd-mysql`.

```bash
# Backend (terminal 1)
python3 --version                 # debe ser 3.12 o más nueva (ver nota abajo)
python3 -m venv venv
source venv/bin/activate          # en Windows: venv\Scripts\activate
pip install -r requirements.txt
fastapi dev app/main.py --host 127.0.0.1
```

```bash
# Frontend (terminal 2)
cd frontend
npm install
npm run dev
```

Abrir **http://127.0.0.1:5173** (no `localhost`: debe coincidir con la Redirect URI de Spotify).

**Si `python3` es una versión vieja.** En macOS, `python3` suele ser el Python
3.9 del sistema. Con él, `pip install` falla con
`No matching distribution found for fastapi[standard]==0.165.0`. En ese caso,
instala Python 3.12 o más nuevo y crea el venv con esa versión, por ejemplo
`python3.13 -m venv venv` (en Windows: `py -3.13 -m venv venv`). Si ya se había
creado con la versión vieja, bórralo antes (`rm -rf venv`).

**En Windows (PowerShell):** la `\` al final de línea no sirve para continuar
un comando; escribe el `docker run` en una sola línea:

```powershell
docker run -d --name proyecto-bd-mysql --env-file .env -p 127.0.0.1:3307:3306 -v proyecto_bd_mysql:/var/lib/mysql --restart unless-stopped proyecto-bd-mysql
```

### Qué se ve al entrar

Los datos iniciales traen dos usuarios ligados a cuentas de Spotify concretas,
el top 50 de Deezer y 10 jams de ejemplo. Quien entre con otra cuenta de
Spotify elige su nombre de usuario la primera vez y empieza sin jams (el
catálogo de canciones sí está cargado).

## Cómo se conectan

1. El frontend hace el login con Spotify (PKCE) y obtiene un access token.
2. Para llamar a la API envía ese token en `Authorization: Bearer <token>`.
3. La API lo valida con Spotify (`GET /v1/me`) y sabe quién es el usuario.
   El resultado se guarda en caché unos minutos para no llamar a Spotify en cada petición.

| Endpoint      | Auth | Descripción                              |
|---------------|------|------------------------------------------|
| `GET /`       | No   | Mensaje de bienvenida                    |
| `GET /health` | No   | Estado de la API                         |
| `GET /me`     | Sí   | Usuario de Spotify dueño del token       |
| `POST /auth/sesion`   | Sí | Usuario registrado: actualiza su foto y devuelve su `usuario`. Primer inicio de sesión: `registrado=false` + nombre de Spotify sugerido (no crea nada) |
| `POST /auth/cerrar-sesion` | Sí | Termina el jam activo del usuario, si tiene uno (`jam_finalizado_id`). El frontend la llama antes de borrar los tokens |
| `POST /usuarios`      | Sí | Registro (primer inicio de sesión): crea el `usuario` con el nombre elegido (409 si el nombre está en uso) |
| `GET /usuarios/me`    | Sí | Registro del usuario en la BD (404 si aún no se registró) |
| `PATCH /usuarios/me`  | Sí | Cambia `nombre_usuario` (409 si ya lo usa otro usuario) |
| `GET /usuarios/disponibilidad?nombre_usuario=…` | Sí | ¿Está libre ese nombre? (para validar mientras se escribe; funciona también antes de registrarse) |
| `GET /jams/ultimos`   | Sí | Los 5 jams más recientes (pantalla principal) |
| `GET /jams?pagina=1`  | Sí | "Todos tus jams": página de 20, más recientes primero, con `total` y `total_paginas` |
| `GET /jams/activo`    | Sí | El jam `ACTIVO` del usuario, o `null` |
| `POST /jams`          | Sí | Inicia un jam `ACTIVO` llamado "Jam #id" (409 si ya hay uno activo) |
| `GET /jams/{id}`      | Sí | Un jam (404 si no existe o no es del usuario) |
| `PATCH /jams/{id}`    | Sí | Edita `nombre` y/o `descripcion` |
| `POST /jams/{id}/finalizar` | Sí | Pasa el jam a `FINALIZADO` y registra `fecha_fin` |
| `POST /jams/{id}/canciones` | Sí | Registra la canción que suena en Spotify (la busca en Deezer) |
| `GET /jams/{id}/canciones`  | Sí | Canciones del jam sin repetidos, en orden de primera escucha |
| `GET /metricas/resumen` | Sí | Cuántas canciones, artistas, álbumes y géneros distintos escuchaste (últimos 30 días) |
| `GET /metricas/top` | Sí | Top 5 de canciones, artistas, álbumes y géneros (últimos 30 días, jams finalizados) |
| `GET /metricas/top/{canciones\|artistas\|albumes\|generos}` | Sí | Top 20 de uno de los cuatro |

## Base de datos (MySQL 8 en Docker)

Las tablas `usuario`, `jam`, `album`, `cancion`, `album_cancion`, `lista_jam`,
`artista`, `album_artista`, `cancion_artista`, `genero` y `album_genero` del
diagrama ER están en MySQL 8.4. El esquema es [app/db/schema.sql](app/db/schema.sql)
y la imagen de Docker lo carga sola la primera vez que arranca. Además de las
tablas, el script trae datos iniciales: 2 usuarios, el top 50 de Deezer (con
sus álbumes, artistas y géneros) y 5 jams por usuario con sus escuchas. Las
fechas de los jams se calculan desde `NOW()`, así que siempre caen en los
últimos 30 días.

### Levantar el servidor (la primera vez)

Docker Desktop debe estar abierto. Desde la raíz del proyecto:

```bash
cp .env.example .env        # y cambia las contraseñas (MYSQL_PASSWORD y la de DATABASE_URL deben coincidir)

docker build -f docker/mysql/Dockerfile -t proyecto-bd-mysql .
docker run -d --name proyecto-bd-mysql --env-file .env \
  -p 127.0.0.1:3307:3306 -v proyecto_bd_mysql:/var/lib/mysql \
  --restart unless-stopped proyecto-bd-mysql

docker logs -f proyecto-bd-mysql   # espera "ready for connections" (Ctrl+C para salir)
```

- Escucha en el puerto **3307** (el 3306 suele usarlo XAMPP) y solo en `127.0.0.1`.
- Los datos viven en el volumen `proyecto_bd_mysql`: se conservan aunque se
  borre el contenedor. Con `--restart unless-stopped` arranca solo al abrir Docker.
- La API lee `DATABASE_URL` de `.env` (está en `.gitignore`: tiene las contraseñas).

Uso diario:

```bash
docker stop proyecto-bd-mysql      # detener
docker start proyecto-bd-mysql     # volver a arrancar

# Consola de MySQL (pide MYSQL_PASSWORD)
docker exec -it proyecto-bd-mysql mysql -u app -p proyecto_bd
```

`schema.sql` solo se ejecuta con el volumen vacío. Para empezar de cero tras
cambiar el esquema (**borra todos los datos**):

```bash
docker rm -f proyecto-bd-mysql && docker volume rm proyecto_bd_mysql
docker build -f docker/mysql/Dockerfile -t proyecto-bd-mysql .
# y el mismo docker run de arriba
```

### Cómo la usa la API

- SQLAlchemy con **SQL nativo** (`conn.execute(text("..."), {...})`, sin
  modelos ORM). Cada operación está en `app/crud.py`.
- Lecturas con `engine.connect()`; escrituras en una transacción con
  `engine.begin()` (COMMIT al terminar, ROLLBACK si hay un error). Para
  modificar un jam se bloquea su fila con `SELECT ... FOR UPDATE`.
- Las reglas las hace cumplir MySQL: llaves foráneas, `UNIQUE` (p. ej. un solo
  jam `ACTIVO` por usuario, con la columna generada `usuario_activo_id`) y
  `CHECK`. Un `UNIQUE` violado (error 1062) se responde con 409.
- Fechas en `DATETIME` en UTC (el servidor usa `time_zone = '+00:00'`, en
  `docker/mysql/my.cnf`); la API
  las devuelve con `+00:00`.
- Los jams no tienen foto: en la app se muestran con el ícono ♫.

- El frontend llama a `POST /auth/sesion` al iniciar sesión para saber si el
  usuario ya está registrado.
- Los tokens de Spotify no se guardan en la BD: el frontend los envía en el
  header `Authorization` de cada petición y el backend los valida contra Spotify.
- En el primer inicio de sesión el usuario no existe todavía: la app muestra
  `/registro` con su nombre de Spotify ya escrito (marcado como "en uso" si otra
  persona lo tiene) y lo crea con `POST /usuarios`. Hasta entonces, las rutas que
  necesitan usuario (jams, métricas…) responden 403.
- Relación 1:N: un usuario puede tener muchos `jam`, pero solo uno `ACTIVO` a la vez.
- `usuario.nombre_usuario` es único y se compara sin distinguir mayúsculas ni
  acentos (con la collation por defecto de MySQL 8, `utf8mb4_0900_ai_ci`). Al registrarse se propone el nombre de Spotify; después lo edita el
  usuario en `/perfil` y no se sobrescribe al volver a iniciar sesión.

## Métricas (RF-MET-001)

Cuenta cada escucha de `lista_jam` que pertenece a un jam **FINALIZADO** del
usuario y cuya `fecha_escucha` es de los últimos 30 días (las de un jam activo
cuentan al finalizarlo). En empate gana la escucha más reciente. Para el top de
artistas, una canción con varios artistas suma una reproducción a cada uno.
Las consultas SQL (MySQL) están en `app/crud.py` (`top5_*` y `top20_*` de
canciones, álbumes, artistas y géneros).

## Canciones del jam

Mientras hay un jam activo, el frontend consulta Spotify cada 5 s (también con
la pestaña en segundo plano) y, cuando cambia la canción, llama a
`POST /jams/{id}/canciones`. El backend:

1. Busca la canción en la API pública de **Deezer** (las tablas `album` y
   `cancion` usan `deezer_id`, `upc`, `isrc`...). Prefiere la edición del
   mismo álbum que suena en Spotify y, si no, usa el ISRC.
2. Guarda `album`, `cancion`, `album_cancion`, `artista`, `album_artista`,
   `cancion_artista`, `genero` y `album_genero` (sin duplicar) y agrega una fila
   a `lista_jam` con la fecha de escucha. En Deezer el género es del álbum, así
   que el género de una canción es el de su álbum.

Si Deezer no entrega algún dato (por ejemplo, los géneros o el UPC de un
álbum), la canción se guarda sin él y el frontend solo muestra lo que sí existe.

No se registran: canciones en pausa, podcasts, anuncios, archivos locales ni
canciones que no existen en Deezer. La misma canción dos veces seguidas cuenta
una sola vez.

Limitación: la detección ocurre en el navegador, así que la app debe estar
abierta (en cualquier pestaña) para que se registren las canciones.
- El backend no guarda ni devuelve tokens de Spotify.

## Archivos

| Archivo | Qué contiene |
|---|---|
| `docker/mysql/` | `Dockerfile` y configuración (`my.cnf`) del servidor MySQL 8.4 |
| `app/db/conexion.py` | Conexión a MySQL (`engine`) y dependencia `get_engine` |
| `app/db/schema.sql` | `CREATE TABLE` (MySQL 8) |
| `app/crud.py` | Operaciones por tabla, cada una con su sentencia SQL |
| `app/models.py` | Modelos de las tablas y de las respuestas |
| `app/routers/` | Endpoints, con las operaciones marcadas |
| `app/deezer.py` | Cliente de la API de Deezer y emparejamiento de canciones |
| `app/catalogo.py` | Resuelve canción de Spotify → Deezer (con caché en memoria) |

Para proteger un endpoint nuevo:

```python
from fastapi import Depends
from .auth import SpotifyUser, get_current_user

@app.get("/algo")
def algo(user: SpotifyUser = Depends(get_current_user)):
    return {"hola": user.display_name}
```

## Variables de entorno

| Variable              | Dónde     | Por defecto              |
|-----------------------|-----------|--------------------------|
| `CORS_ORIGINS`        | API       | `http://127.0.0.1:5173` (separados por comas) |
| `TOKEN_CACHE_SECONDS` | API       | `300`                    |
| `DATABASE_URL`        | API (`.env`) | — (obligatoria; ver `.env.example`) |
| `MYSQL_*`             | Docker (`.env`) | — (contraseñas y nombre de la base) |
| `VITE_API_URL`        | frontend/.env.local | `http://127.0.0.1:8000` |
