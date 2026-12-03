"""Resuelve una canción de Spotify a sus datos de Deezer (canción + álbum).

Todo lo que toca la red ocurre aquí, FUERA de la transacción de la BD; luego
el endpoint guarda el resultado en una transacción corta.
"""

import time
from dataclasses import dataclass

import httpx
from starlette.concurrency import run_in_threadpool

from . import crud, deezer
from sqlalchemy import Engine

from .models import CancionSpotifyIn


@dataclass(frozen=True)
class CancionResuelta:
    cancion: deezer.CancionDeezer
    album: deezer.AlbumDeezer
    artistas_cancion: tuple[deezer.ArtistaDeezer, ...]
    # Vacíos si el álbum ya estaba en la BD (sus artistas y géneros ya se guardaron).
    artistas_album: tuple[deezer.ArtistaDeezer, ...]
    generos_album: tuple[deezer.GeneroDeezer, ...] = ()


# El esquema no guarda el id de Spotify, así que se recuerda en memoria qué
# canción de Deezer corresponde a cada track de Spotify para no repetir la
# búsqueda cada vez que suena.
# (Se podría persistir con una columna cancion.id_spotify o en Redis.)
_TTL_ENCONTRADA_S = 6 * 3600
_TTL_NO_ENCONTRADA_S = 30 * 60
_MAX_ENTRADAS = 5000
_cache: dict[str, tuple[float, CancionResuelta | None]] = {}


def _cache_get(clave: str) -> tuple[bool, CancionResuelta | None]:
    entrada = _cache.get(clave)
    if entrada and entrada[0] > time.monotonic():
        return True, entrada[1]
    _cache.pop(clave, None)
    return False, None


def _cache_set(clave: str, valor: CancionResuelta | None) -> None:
    if len(_cache) >= _MAX_ENTRADAS:
        _cache.clear()
    ttl = _TTL_ENCONTRADA_S if valor else _TTL_NO_ENCONTRADA_S
    _cache[clave] = (time.monotonic() + ttl, valor)


def _album_ya_guardado(engine: Engine, deezer_id: str) -> bool:
    # SELECT * FROM album WHERE deezer_id = :deezer_id
    with engine.connect() as conn:
        return crud.obtener_album_por_deezer_id(conn, deezer_id) is not None


async def resolver(http: httpx.AsyncClient, engine: Engine, entrada: CancionSpotifyIn) -> CancionResuelta | None:
    """Devuelve la canción y su álbum en Deezer, o None si no existe allí.

    Lanza deezer.DeezerNoDisponible si Deezer falla temporalmente.
    """
    encontrada, valor = _cache_get(entrada.spotify_track_id)
    if encontrada:
        return valor

    try:
        track = await deezer.buscar_track(
            http,
            titulo=entrada.titulo,
            artistas=entrada.artistas,
            album=entrada.album,
            isrc=entrada.isrc,
            duracion_ms=entrada.duracion_ms,
        )
    except deezer.DeezerNoEncontrado:
        _cache_set(entrada.spotify_track_id, None)
        return None

    album = deezer.album_desde_json(track["album"])
    artistas_cancion = deezer.artistas_desde_track(track)
    artistas_album: tuple[deezer.ArtistaDeezer, ...] = ()
    generos_album: tuple[deezer.GeneroDeezer, ...] = ()
    # El UPC, los artistas y los géneros del álbum solo vienen en GET /album/{id}:
    # se consulta únicamente si el álbum aún no está en la BD. Si falla, se guarda
    # sin UPC ni géneros y con el artista principal de la canción como artista del
    # álbum; el frontend solo muestra los datos que sí existen.
    if not await run_in_threadpool(_album_ya_guardado, engine, album.deezer_id):
        try:
            album, artistas_album, generos_album = await deezer.obtener_album(http, album.deezer_id)
        except (deezer.DeezerNoEncontrado, deezer.DeezerNoDisponible):
            artistas_album = artistas_cancion[:1]

    resultado = CancionResuelta(
        cancion=deezer.cancion_desde_track(track),
        album=album,
        artistas_cancion=artistas_cancion,
        artistas_album=artistas_album,
        generos_album=generos_album,
    )
    _cache_set(entrada.spotify_track_id, resultado)
    return resultado
