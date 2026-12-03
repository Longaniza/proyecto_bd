# Servidor MySQL 8.4 (LTS) con el esquema de la app ya cargado.
#
# Construir y levantar (desde la raíz del proyecto; ver README.md):
#   docker build -f docker/mysql/Dockerfile -t proyecto-bd-mysql .
#   docker run -d --name proyecto-bd-mysql --env-file .env \
#     -p 127.0.0.1:3307:3306 -v proyecto_bd_mysql:/var/lib/mysql proyecto-bd-mysql
FROM mysql:8.4

# utf8mb4_0900_ai_ci y hora en UTC.
COPY docker/mysql/my.cnf /etc/mysql/conf.d/proyecto_bd.cnf

# La imagen ejecuta los .sql de esta carpeta la primera vez que arranca (con
# el volumen de datos vacío), dentro de la base MYSQL_DATABASE del .env.
COPY app/db/schema.sql /docker-entrypoint-initdb.d/01-schema.sql
