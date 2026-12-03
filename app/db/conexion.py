"""Conexión a MySQL 8 con SQLAlchemy usando SQL nativo (sin modelos ORM).

La URL viene de la variable DATABASE_URL (en .env; ver config.py):

    mysql+pymysql://usuario:clave@127.0.0.1:3307/proyecto_bd?charset=utf8mb4

Uso en los endpoints (engine = Depends(get_engine)):

- Solo lectura:   with engine.connect() as conn:  ...
- Escritura:      with engine.begin() as conn:    ...
  COMMIT al salir del bloque; ROLLBACK si ocurre una excepción. Dentro de la
  transacción, SELECT ... FOR UPDATE bloquea las filas leídas hasta el COMMIT.

La hora UTC (time_zone '+00:00') la fija el servidor en docker/mysql/my.cnf,
así que cada conexión ya empieza con ese valor.

El esquema está en app/db/schema.sql.
"""

from sqlalchemy import Engine, create_engine

from ..config import DATABASE_URL

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,  # descarta conexiones que MySQL cerró por inactividad
    pool_recycle=3600,
)


def get_engine() -> Engine:
    """Dependencia de FastAPI: el motor (pool de conexiones) de la base de datos."""
    return engine
