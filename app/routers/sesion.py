"""Inicio y cierre de sesión con Spotify.

El frontend llama a POST /auth/sesion justo después de iniciar sesión, para
saber si el usuario ya está registrado en la app.

Al cerrar sesión llama a POST /auth/cerrar-sesion, que termina el jam activo
del usuario si tiene uno.

El primer inicio de sesión no crea el usuario: responde registrado=False con el
nombre de Spotify sugerido, y el usuario se crea al elegir su nombre
(POST /usuarios, ver routers/usuarios.py).

Los tokens de Spotify no se guardan en la BD: el frontend envía el access token
en cada petición (header Authorization) y el backend lo valida contra Spotify.
"""

from fastapi import APIRouter, Depends

from .. import crud
from ..auth import SpotifyUser, get_current_user
from sqlalchemy import Engine

from ..db import get_engine
from ..deps import get_usuario_opcional
from ..models import CierreSesionOut, SesionOut, Usuario, UsuarioOut

router = APIRouter(prefix="/auth", tags=["sesión"])


@router.post("/sesion", response_model=SesionOut)
def iniciar_sesion(
    user: SpotifyUser = Depends(get_current_user),
    engine: Engine = Depends(get_engine),
) -> SesionOut:
    """¿Está registrado este usuario de Spotify?

    - Sí: actualiza su foto (si cambió en Spotify) y devuelve su USUARIO.
    - No (primer inicio de sesión): no guarda nada; propone su nombre de
      Spotify e indica si ya lo usa otra persona.
    """
    # Una sola transacción: COMMIT al salir, ROLLBACK si hay una excepción.
    with engine.begin() as conn:
        # SELECT * FROM usuario WHERE spotify_id = :spotify_id
        usuario = crud.obtener_usuario_por_spotify_id(conn, user.id)

        if usuario is None:
            # Primer inicio de sesión: se propone su nombre de Spotify.
            # SELECT usuario_id FROM usuario WHERE nombre_usuario = :nombre (libre si no hay fila)
            sugerido = crud.disponibilidad_nombre(conn, crud.nombre_de_spotify(user), usuario=None)
            return SesionOut(registrado=False, usuario=None, nombre_sugerido=sugerido)

        # UPDATE usuario SET foto_perfil_url = :foto WHERE usuario_id = :usuario_id (solo si cambió)
        usuario = crud.actualizar_foto_usuario(conn, usuario, user)

    return SesionOut(registrado=True, usuario=UsuarioOut.model_validate(usuario.model_dump()))


@router.post("/cerrar-sesion", response_model=CierreSesionOut)
def cerrar_sesion(
    usuario: Usuario | None = Depends(get_usuario_opcional),
    engine: Engine = Depends(get_engine),
) -> CierreSesionOut:
    """Al cerrar sesión se termina el jam activo del usuario, si tiene uno.

    El frontend llama aquí antes de borrar los tokens de Spotify (los necesita
    para autenticarse). Un usuario sin registrar no tiene jams: no hay nada que hacer.
    """
    if usuario is None:
        return CierreSesionOut()

    # SELECT ... FOR UPDATE + UPDATE en la misma transacción:
    #   SELECT jam_id FROM jam WHERE usuario_id = :usuario_id AND estado = 'ACTIVO' FOR UPDATE
    #   UPDATE jam SET estado = 'FINALIZADO', fecha_fin = CURRENT_TIMESTAMP WHERE jam_id = :jam_id ...
    with engine.begin() as conn:
        jam = crud.finalizar_jam_activo(conn, usuario.usuario_id)
    return CierreSesionOut(jam_finalizado_id=jam.jam_id if jam else None)
