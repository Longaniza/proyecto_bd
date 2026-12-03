"""Jams: crear, consultar, editar y finalizar.

Reglas:
- Un usuario solo ve y modifica sus propios jams (si no, 404).
- Un usuario puede tener como máximo un jam ACTIVO a la vez.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from starlette.concurrency import run_in_threadpool

from .. import catalogo, crud
from sqlalchemy import Connection, Engine

from ..db import get_engine
from ..deezer import DeezerNoDisponible
from ..deps import get_usuario_actual
from ..models import (
    CancionJamOut,
    CancionResumenOut,
    CancionSpotifyIn,
    EstadoJam,
    Jam,
    JamOut,
    JamPaginaOut,
    JamUpdate,
    RegistroCancionOut,
    Usuario,
)

router = APIRouter(prefix="/jams", tags=["jams"])


def _a_salida(jam: Jam) -> JamOut:
    fin = jam.fecha_fin or datetime.now(timezone.utc)
    duracion = max(0, int((fin - jam.fecha_inicio).total_seconds()))
    return JamOut(**jam.model_dump(), duracion_segundos=duracion)


def _no_encontrado() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "Jam no encontrado")


# -----------------------------------------------------------------------------
# Consultas
# -----------------------------------------------------------------------------


@router.get("", response_model=JamPaginaOut)
def listar_jams(
    pagina: int = Query(default=1, ge=1, le=100_000, description="Página (20 jams por página), empieza en 1"),
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> JamPaginaOut:
    """"Todos tus jams": una página de 20, del más reciente al más antiguo.

    Si la página no existe (p. ej. se borraron jams), `jams` viene vacío y
    `total_paginas` indica cuál es la última.
    """
    # Dos consultas con la misma conexión: la página (LIMIT 20 OFFSET ...) y el total (COUNT(*)).
    with engine.connect() as conn:
        jams = crud.pagina_de_jams(conn, usuario.usuario_id, pagina)
        total = crud.contar_jams(conn, usuario.usuario_id)
    return JamPaginaOut(
        pagina=pagina,
        por_pagina=crud.JAMS_POR_PAGINA,
        total=total,
        total_paginas=-(-total // crud.JAMS_POR_PAGINA),  # división hacia arriba
        jams=[_a_salida(j) for j in jams],
    )


# Rutas fijas antes de /{jam_id} para que "ultimos" o "activo" no se lean como un id.
@router.get("/ultimos", response_model=list[JamOut])
def listar_ultimos_jams(
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> list[JamOut]:
    """Pantalla principal: los 5 jams más recientes."""
    with engine.connect() as conn:
        jams = crud.ultimos5_jams(conn, usuario.usuario_id)
    return [_a_salida(j) for j in jams]


@router.get("/activo", response_model=JamOut | None)
def obtener_jam_activo(
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> JamOut | None:
    """El jam ACTIVO del usuario, o null si no tiene ninguno."""
    with engine.connect() as conn:
        jam = crud.obtener_jam_activo(conn, usuario.usuario_id)
    return _a_salida(jam) if jam else None


@router.get("/{jam_id}", response_model=JamOut)
def obtener_jam(
    jam_id: int,
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> JamOut:
    with engine.connect() as conn:
        jam = crud.obtener_jam_de_usuario(conn, jam_id, usuario.usuario_id)
    if jam is None:
        raise _no_encontrado()
    return _a_salida(jam)


# -----------------------------------------------------------------------------
# RF-JAM-001: iniciar un jam
# -----------------------------------------------------------------------------


@router.post("", response_model=JamOut, status_code=status.HTTP_201_CREATED)
def crear_jam(
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> JamOut:
    """Crea un jam ACTIVO llamado "Jam #<id>". Falla con 409 si ya hay uno activo."""
    # Comprobación + INSERT en la misma transacción.
    with engine.begin() as conn:
        # Se consulta antes para dar un mensaje con el nombre del jam activo.
        activo = crud.obtener_jam_activo(conn, usuario.usuario_id)
        if activo is not None:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"Ya tienes un jam activo ({activo.nombre}). Termínalo antes de crear otro.",
            )
        try:
            # INSERT INTO jam ... + UPDATE jam SET nombre = CONCAT('Jam #', jam_id) ...
            jam = crud.crear_jam(conn, usuario.usuario_id)
        except crud.YaHayJamActivo:
            # Dos peticiones a la vez: el UNIQUE de uq_jam_un_activo_por_usuario rechazó la segunda.
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Ya tienes un jam activo. Termínalo antes de crear otro."
            )
    return _a_salida(jam)


# -----------------------------------------------------------------------------
# RF-JAM-002: editar nombre y descripción
# -----------------------------------------------------------------------------


@router.patch("/{jam_id}", response_model=JamOut)
def editar_jam(
    jam_id: int,
    cambios: JamUpdate,
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> JamOut:
    """Actualiza nombre y/o descripción (solo los campos enviados)."""
    campos = cambios.model_dump(exclude_unset=True)

    with engine.begin() as conn:
        # SELECT ... FOR UPDATE: bloquea el jam hasta el COMMIT.
        jam = crud.obtener_jam_de_usuario(conn, jam_id, usuario.usuario_id, bloquear=True)
        if jam is None:
            raise _no_encontrado()
        if campos:
            # UPDATE jam SET nombre = :nombre, descripcion = :descripcion WHERE jam_id = :jam_id
            jam = crud.actualizar_jam(conn, jam_id, campos)
    return _a_salida(jam)


# -----------------------------------------------------------------------------
# RF-JAM-005: terminar un jam
# -----------------------------------------------------------------------------


@router.post("/{jam_id}/finalizar", response_model=JamOut)
def finalizar_jam(
    jam_id: int,
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> JamOut:
    """Pasa el jam a FINALIZADO y registra fecha_fin. 409 si ya estaba finalizado."""
    with engine.begin() as conn:
        # SELECT ... FOR UPDATE: si llegan dos peticiones a la vez, la segunda
        # espera el COMMIT de la primera y ya ve el jam FINALIZADO.
        jam = crud.obtener_jam_de_usuario(conn, jam_id, usuario.usuario_id, bloquear=True)
        if jam is None:
            raise _no_encontrado()
        if jam.estado == EstadoJam.FINALIZADO:
            raise HTTPException(status.HTTP_409_CONFLICT, "El jam ya está finalizado")

        # UPDATE jam SET estado = 'FINALIZADO', fecha_fin = CURRENT_TIMESTAMP WHERE jam_id = :jam_id AND estado = 'ACTIVO'
        jam = crud.finalizar_jam(conn, jam_id)
    return _a_salida(jam)


# -----------------------------------------------------------------------------
# Canciones del jam (LISTA_JAM)
# -----------------------------------------------------------------------------


def _exigir_jam_activo(conn: Connection, jam_id: int, usuario_id: int, *, bloquear: bool = False) -> Jam:
    jam = crud.obtener_jam_de_usuario(conn, jam_id, usuario_id, bloquear=bloquear)
    if jam is None:
        raise _no_encontrado()
    if jam.estado != EstadoJam.ACTIVO:
        raise HTTPException(status.HTTP_409_CONFLICT, "El jam ya está finalizado")
    return jam


@router.post("/{jam_id}/canciones", response_model=RegistroCancionOut)
async def registrar_cancion(
    jam_id: int,
    entrada: CancionSpotifyIn,
    request: Request,
    response: Response,
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> RegistroCancionOut:
    """Registra la canción que está sonando en Spotify en el jam ACTIVO.

    El frontend la llama cada vez que detecta un cambio de canción. Responde
    201 si se agregó a LISTA_JAM y 200 si no hacía falta (repetida / no encontrada).
    """

    # 1. Comprobación rápida antes de consultar Deezer.
    def comprobar() -> None:
        with engine.connect() as conn:
            _exigir_jam_activo(conn, jam_id, usuario.usuario_id)

    await run_in_threadpool(comprobar)

    # 2. Buscar en Deezer (fuera de la transacción: es una llamada de red).
    try:
        resuelta = await catalogo.resolver(request.app.state.http, engine, entrada)
    except DeezerNoDisponible:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Deezer no está disponible en este momento",
            headers={"Retry-After": "30"},
        )
    if resuelta is None:
        return RegistroCancionOut(registrada=False, motivo="no_encontrada")

    # 3. Guardar catálogo + LISTA_JAM en una sola transacción.
    def guardar() -> RegistroCancionOut:
        with engine.begin() as conn:
            # Se vuelve a comprobar: el jam pudo finalizarse mientras se consultaba Deezer.
            # SELECT ... FOR UPDATE bloquea el jam hasta el COMMIT, así que nadie
            # puede finalizarlo mientras se guarda la canción.
            _exigir_jam_activo(conn, jam_id, usuario.usuario_id, bloquear=True)

            # Catálogo: álbum, canción, versión (album_cancion), artistas y
            # géneros se buscan primero con SELECT por su columna UNIQUE; si ya
            # están guardados se usan tal cual. Si no, se insertan y Python arma
            # la fila con el id nuevo (resultado.lastrowid) y los datos de Deezer
            # que ya tiene en `resuelta`. Los vínculos de las tablas puente usan
            # INSERT IGNORE. Así lo que ya estaba guardado no se duplica.
            album = crud.obtener_o_crear_album(conn, resuelta.album)
            cancion = crud.obtener_o_crear_cancion(conn, resuelta.cancion)
            album_cancion = crud.obtener_o_crear_album_cancion(conn, album.album_id, cancion.cancion_id)

            # Artistas del álbum y de la canción (principal primero).
            for artista_deezer in resuelta.artistas_album:
                artista = crud.obtener_o_crear_artista(conn, artista_deezer)
                crud.vincular_album_artista(conn, album.album_id, artista.artista_id)
            # Géneros del álbum (solo vienen cuando el álbum es nuevo).
            for genero_deezer in resuelta.generos_album:
                genero = crud.obtener_o_crear_genero(conn, genero_deezer)
                crud.vincular_album_genero(conn, album.album_id, genero.genero_id)
            for artista_deezer in resuelta.artistas_cancion:
                artista = crud.obtener_o_crear_artista(conn, artista_deezer)
                crud.vincular_cancion_artista(conn, cancion.cancion_id, artista.artista_id)

            resumen = CancionResumenOut(
                cancion_id=cancion.cancion_id,
                titulo=cancion.titulo,
                # Los artistas de la canción, en orden (principal primero), vienen
                # de Deezer en `resuelta`: Python toma sus nombres de ahí.
                artistas=[artista.nombre for artista in resuelta.artistas_cancion],
                album_nombre=album.nombre,
                cover_url=album.cover_url,
                duration=cancion.duration,
            )

            # Si es la misma que la última registrada (p. ej. otra pestaña ya la
            # registró o está en repetición) no se duplica.
            if crud.ultima_cancion_de_jam(conn, jam_id) == cancion.cancion_id:
                return RegistroCancionOut(registrada=False, motivo="repetida", cancion=resumen)

            # INSERT INTO lista_jam: la respuesta solo necesita la canción
            # (`resumen`), así que la fila de la escucha no se vuelve a leer.
            crud.agregar_a_lista_jam(conn, jam_id, album_cancion.album_cancion_id)
            return RegistroCancionOut(registrada=True, motivo="registrada", cancion=resumen)

    resultado = await run_in_threadpool(guardar)
    if resultado.registrada:
        response.status_code = status.HTTP_201_CREATED
    return resultado


@router.get("/{jam_id}/canciones", response_model=list[CancionJamOut])
def listar_canciones(
    jam_id: int,
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> list[CancionJamOut]:
    """Canciones escuchadas durante el jam, sin repetidos, en orden de primera escucha."""
    with engine.connect() as conn:
        if crud.obtener_jam_de_usuario(conn, jam_id, usuario.usuario_id) is None:
            raise _no_encontrado()
        # Consulta con ROW_NUMBER() OVER (PARTITION BY cancion_id ...)
        return crud.listar_canciones_de_jam(conn, jam_id)
