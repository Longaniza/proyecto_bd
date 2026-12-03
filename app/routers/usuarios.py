"""Usuarios: registro (primer inicio de sesión), perfil y nombre de usuario."""

from fastapi import APIRouter, Depends, HTTPException, Query, status

from .. import crud
from ..auth import SpotifyUser, get_current_user
from sqlalchemy import Engine

from ..db import get_engine
from ..deps import get_usuario_actual, get_usuario_opcional
from ..models import (
    DisponibilidadNombreOut,
    NombreUsuarioIn,
    SesionOut,
    Usuario,
    UsuarioOut,
)

router = APIRouter(prefix="/usuarios", tags=["usuarios"])


@router.post("", response_model=SesionOut, status_code=status.HTTP_201_CREATED)
def registrar_usuario(
    body: NombreUsuarioIn,
    user: SpotifyUser = Depends(get_current_user),
    engine: Engine = Depends(get_engine),
) -> SesionOut:
    """Primer inicio de sesión: crea el USUARIO con el nombre elegido.

    409 si esa cuenta de Spotify ya está registrada o si el nombre ya lo usa otra persona.
    """
    # En una transacción:
    #   INSERT INTO usuario (...) VALUES (...)
    #   SELECT * FROM usuario WHERE usuario_id = :id (resultado.lastrowid)
    # Si la cuenta ya está registrada o el nombre ya lo usa otra persona, un
    # UNIQUE rechaza el INSERT (IntegrityError 1062). Python lee en el error qué
    # restricción falló (spotify_id o nombre_usuario) y responde 409 con el mensaje
    # que corresponde.
    with engine.begin() as conn:
        try:
            usuario = crud.registrar_usuario(conn, user, body.nombre_usuario)
        except crud.UsuarioYaRegistrado:
            raise HTTPException(status.HTTP_409_CONFLICT, "Tu cuenta ya está registrada")
        except crud.NombreEnUso:
            raise HTTPException(status.HTTP_409_CONFLICT, "Ese nombre de usuario ya está en uso")

    return SesionOut(registrado=True, usuario=UsuarioOut.model_validate(usuario.model_dump()))


@router.get("/me", response_model=SesionOut)
def obtener_mi_usuario(
    user: SpotifyUser = Depends(get_current_user),
    engine: Engine = Depends(get_engine),
) -> SesionOut:
    """Devuelve el registro (fila de USUARIO) del usuario autenticado. 404 si aún no se registró."""
    # Solo lectura: no hace falta una transacción de escritura.
    with engine.connect() as conn:
        usuario = crud.obtener_usuario_por_spotify_id(conn, user.id)
    if usuario is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no registrado")

    return SesionOut(registrado=True, usuario=UsuarioOut.model_validate(usuario.model_dump()))


@router.get("/disponibilidad", response_model=DisponibilidadNombreOut)
def comprobar_nombre_usuario(
    nombre_usuario: str = Query(max_length=200),
    usuario: Usuario | None = Depends(get_usuario_opcional),
    engine: Engine = Depends(get_engine),
) -> DisponibilidadNombreOut:
    """¿Está libre este nombre de usuario? (para validar mientras se escribe).

    Funciona también antes de registrarse (usuario=None), para el formulario de
    registro. Para un usuario registrado, su nombre actual idéntico no está
    disponible (no sería un cambio); con otras mayúsculas o acentos sí.
    """
    # SELECT usuario_id FROM usuario WHERE nombre_usuario = :nombre
    # Python decide: libre si no hay fila o si es la del propio usuario.
    with engine.connect() as conn:
        return crud.disponibilidad_nombre(conn, nombre_usuario, usuario)


@router.patch("/me", response_model=UsuarioOut)
def editar_nombre_usuario(
    cambios: NombreUsuarioIn,
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> UsuarioOut:
    """Cambia el nombre de usuario. 409 si ya lo usa otra persona o si es el mismo que ya tiene."""
    # `usuario` ya viene cargado (get_usuario_actual): Python compara su nombre
    # actual con el nuevo con "==" (exacto) y, si es idéntico, responde 409 sin
    # tocar la base.
    #
    # COMMIT al salir, ROLLBACK si hay una excepción. Con UNIQUE (nombre_usuario)
    # basta con el UPDATE: si otra persona ya tiene el nombre, MySQL lo rechaza
    # (IntegrityError 1062 → 409), aunque dos personas lo pidan a la vez.
    with engine.begin() as conn:
        try:
            actualizado = crud.actualizar_nombre_usuario(conn, usuario, cambios.nombre_usuario)
        except crud.NombreIgualAlActual:
            raise HTTPException(status.HTTP_409_CONFLICT, "Ese ya es tu nombre de usuario actual")
        except crud.NombreEnUso:
            raise HTTPException(status.HTTP_409_CONFLICT, "Ese nombre de usuario ya está en uso")

    return UsuarioOut.model_validate(actualizado.model_dump())
