from fastapi import Depends, HTTPException, status

from . import crud
from .auth import SpotifyUser, get_current_user
from sqlalchemy import Engine

from .db import get_engine
from .models import Usuario

REGISTRO_PENDIENTE = "Completa tu registro (elige tu nombre de usuario) para usar la app"


def get_usuario_opcional(
    user: SpotifyUser = Depends(get_current_user),
    engine: Engine = Depends(get_engine),
) -> Usuario | None:
    """Fila de USUARIO del usuario autenticado, o None si aún no se registró."""
    with engine.connect() as conn:
        return crud.obtener_usuario_por_spotify_id(conn, user.id)


def get_usuario_actual(usuario: Usuario | None = Depends(get_usuario_opcional)) -> Usuario:
    """Fila de USUARIO del usuario autenticado.

    El usuario se crea al completar el registro (POST /usuarios), no
    automáticamente: hasta entonces las rutas que lo necesitan responden 403.
    """
    if usuario is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, REGISTRO_PENDIENTE)
    return usuario
