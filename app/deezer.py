"""Cliente mínimo de la API pública de Deezer (no requiere clave).

Las tablas ALBUM y CANCION usan identificadores y datos de Deezer (deezer_id,
upc, isrc...), así que cada canción detectada en Spotify se busca aquí.

Estrategia de búsqueda, en orden:
1. Artista + título, prefiriendo el resultado cuyo álbum coincide con el que
   suena en Spotify (buscar solo por ISRC a veces devuelve un recopilatorio).
   Nota: el filtro album:"..." de Deezer no devuelve resultados, por eso el
   álbum se compara en los resultados en lugar de usarlo en la búsqueda.
2. ISRC (código compartido entre Spotify y Deezer).
3. El mejor resultado de (1) por título y duración aunque el álbum no coincida.

Límite de Deezer: 50 peticiones cada 5 segundos por IP.
"""

import re
from dataclasses import dataclass
from datetime import date

import httpx

DEEZER_API = "https://api.deezer.com"
TOLERANCIA_DURACION_S = 10


class DeezerNoEncontrado(Exception):
    pass


class DeezerNoDisponible(Exception):
    """Error temporal (sin red, cuota excedida, servicio ocupado): reintentar más tarde."""


@dataclass(frozen=True)
class CancionDeezer:
    deezer_id: str
    titulo: str
    isrc: str | None
    duration: int | None
    fecha_lanzamiento: date | None


@dataclass(frozen=True)
class AlbumDeezer:
    deezer_id: str
    nombre: str
    upc: str | None
    cover_url: str | None
    fecha_lanzamiento: date | None


@dataclass(frozen=True)
class ArtistaDeezer:
    deezer_id: str
    nombre: str
    imagen_url: str | None


@dataclass(frozen=True)
class GeneroDeezer:
    deezer_id: str
    nombre: str


# --- Normalización ----------------------------------------------------------------

_SEGMENTO = re.compile(r"\s*[\(\[]([^\)\]]*)[\)\]]|\s+-\s+(.*)$")  # "(...)", "[...]" o " - ..."
_FEAT = re.compile(r"\s(?:feat|ft)\.?\s[^\(\[\-]*", re.IGNORECASE)  # "Despacito feat. Justin Bieber"
# Indican otra versión de la canción: se conservan para no confundirla con la original.
_VERSION_DISTINTA = re.compile(r"remix|mix\b|live|'s version|en vivo|ac[uú]stic|acoustic|instrumental|sped up|slowed|karaoke|demo")
# Ruido de catálogo: se descarta para poder comparar entre Spotify y Deezer.
_RUIDO = re.compile(
    r"remaster|feat|ft\.|\bwith\b|\bcon\b|mono|stereo|deluxe|edition|edici[oó]n|expanded|anniversary|aniversario|bonus|version|versi[oó]n|\d{4}"
)


def _limpiar_segmento(match: re.Match) -> str:
    contenido = (match.group(1) or match.group(2) or "").casefold()
    if _VERSION_DISTINTA.search(contenido) or not _RUIDO.search(contenido):
        return f" {contenido}"
    return ""


def normalizar(texto: str | None) -> str:
    """Para comparar títulos/álbumes entre Spotify y Deezer.

    'Bohemian Rhapsody - Remastered 2011'     -> 'bohemian rhapsody'
    'A Night At The Opera (2011 Remaster)'    -> 'a night at the opera'
    'Despacito - Remix'                       -> 'despacito remix'   (otra versión: se conserva)
    """
    if not texto:
        return ""
    t = _FEAT.sub(" ", texto)
    t = _SEGMENTO.sub(_limpiar_segmento, t.casefold())
    t = re.sub(r"[^\w\s]", " ", t)
    return " ".join(t.split())


def _fecha(valor: str | None) -> date | None:
    if not valor or valor.startswith("0000"):
        return None
    try:
        return date.fromisoformat(valor)
    except ValueError:
        return None


def _recortar(texto: str | None, maximo: int) -> str | None:
    return texto[:maximo] if texto else None


def cancion_desde_track(track: dict) -> CancionDeezer:
    return CancionDeezer(
        deezer_id=str(track["id"]),
        titulo=track["title"][:255],  # VARCHAR(255)
        isrc=_recortar(track.get("isrc"), 15),
        duration=track.get("duration") or None,
        fecha_lanzamiento=_fecha(track.get("release_date")),
    )


def album_desde_json(album: dict) -> AlbumDeezer:
    cover = album.get("cover_xl") or album.get("cover_big") or album.get("cover")
    return AlbumDeezer(
        deezer_id=str(album["id"]),
        nombre=album["title"][:255],  # VARCHAR(255)
        upc=_recortar(album.get("upc"), 20),
        cover_url=_recortar(cover, 500),
        fecha_lanzamiento=_fecha(album.get("release_date")),
    )


def _artista(a: dict) -> ArtistaDeezer:
    imagen = a.get("picture_xl") or a.get("picture_big") or a.get("picture")
    return ArtistaDeezer(deezer_id=str(a["id"]), nombre=a["name"][:200], imagen_url=_recortar(imagen, 500))


def _artistas(obj: dict) -> tuple[ArtistaDeezer, ...]:
    """Artistas de un track o álbum, principal primero y sin repetir.

    `contributors` trae a todos (p. ej. Luis Fonsi y Daddy Yankee); si no
    viene, se usa `artist` (el principal).
    """
    lista = obj.get("contributors") or ([obj["artist"]] if obj.get("artist") else [])
    vistos, resultado = set(), []
    for a in lista:
        if a.get("id") is not None and a.get("name") and a["id"] not in vistos:
            vistos.add(a["id"])
            resultado.append(_artista(a))
    return tuple(resultado)


def artistas_desde_track(track: dict) -> tuple[ArtistaDeezer, ...]:
    return _artistas(track)


def _generos(album: dict) -> tuple[GeneroDeezer, ...]:
    """Géneros del álbum (`genres.data`), sin repetir.

    Solo vienen en GET /album/{id}; el álbum que trae un track no los incluye.
    Se descartan ids <= 0 (Deezer usa 0 = "All" y -1 = desconocido).
    """
    vistos, resultado = set(), []
    for g in (album.get("genres") or {}).get("data") or []:
        gid = g.get("id")
        if isinstance(gid, int) and gid > 0 and g.get("name") and gid not in vistos:
            vistos.add(gid)
            resultado.append(GeneroDeezer(deezer_id=str(gid), nombre=g["name"][:100]))  # VARCHAR(100)
    return tuple(resultado)


# --- HTTP -------------------------------------------------------------------------


async def _get(http: httpx.AsyncClient, ruta: str, params: dict | None = None) -> dict:
    try:
        respuesta = await http.get(f"{DEEZER_API}{ruta}", params=params, timeout=8)
    except httpx.HTTPError as error:
        raise DeezerNoDisponible(str(error)) from error
    if respuesta.status_code == 429 or respuesta.status_code >= 500:
        raise DeezerNoDisponible(f"HTTP {respuesta.status_code}")
    if respuesta.status_code == 404:
        raise DeezerNoEncontrado(ruta)

    datos = respuesta.json()
    # Deezer responde 200 con {"error": {...}} en muchos casos.
    if isinstance(datos, dict) and "error" in datos:
        codigo = datos["error"].get("code")
        if codigo in (4, 700):  # cuota excedida / servicio ocupado
            raise DeezerNoDisponible(datos["error"].get("message", "Deezer ocupado"))
        raise DeezerNoEncontrado(datos["error"].get("message", ruta))
    return datos


def _sin_comillas(texto: str) -> str:
    return texto.replace('"', " ").strip()


async def _buscar(http: httpx.AsyncClient, **filtros: str) -> list[dict]:
    consulta = " ".join(f'{campo}:"{_sin_comillas(valor)}"' for campo, valor in filtros.items() if valor)
    datos = await _get(http, "/search/track", {"q": consulta, "limit": 10})
    return datos.get("data", [])


def _mejor_candidato(candidatos: list[dict], titulo_n: str, album_n: str, duracion_s: int | None) -> dict | None:
    mejor, mejor_puntos = None, 1  # se exige al menos coincidir título o álbum
    for c in candidatos:
        diferencia = abs(c["duration"] - duracion_s) if duracion_s and c.get("duration") else None
        if diferencia is not None and diferencia > TOLERANCIA_DURACION_S:
            continue
        puntos = 0
        if normalizar(c.get("title")) == titulo_n:
            puntos += 2
        if album_n and normalizar((c.get("album") or {}).get("title")) == album_n:
            puntos += 3
        if diferencia is not None and diferencia <= 2:
            puntos += 1
        if puntos > mejor_puntos:
            mejor, mejor_puntos = c, puntos
    return mejor


async def buscar_track(
    http: httpx.AsyncClient,
    *,
    titulo: str,
    artistas: list[str],
    album: str | None,
    isrc: str | None,
    duracion_ms: int | None,
) -> dict:
    """Devuelve el track completo de Deezer (GET /track/{id}) o lanza DeezerNoEncontrado."""
    titulo_n, album_n = normalizar(titulo), normalizar(album)
    duracion_s = round(duracion_ms / 1000) if duracion_ms else None
    artista = artistas[0] if artistas else ""

    # 1. Artista + título; si algún resultado es del mismo álbum, ese gana.
    candidatos = await _buscar(http, artist=artista, track=titulo_n) if artista else []
    if not candidatos:  # p. ej. el artista está escrito distinto en Deezer
        datos = await _get(http, "/search/track", {"q": f"{artista} {titulo_n}".strip(), "limit": 10})
        candidatos = datos.get("data", [])
    elegido = _mejor_candidato(candidatos, titulo_n, album_n, duracion_s)
    if elegido and album_n and normalizar(elegido["album"]["title"]) == album_n:
        return await _get(http, f"/track/{elegido['id']}")

    # 2. ISRC
    if isrc:
        try:
            return await _get(http, f"/track/isrc:{isrc}")
        except DeezerNoEncontrado:
            pass

    # 3. El mejor por título y duración, aunque sea de otro álbum.
    if elegido:
        return await _get(http, f"/track/{elegido['id']}")

    raise DeezerNoEncontrado(f"{artista} - {titulo}")


async def obtener_album(
    http: httpx.AsyncClient, album_id: str
) -> tuple[AlbumDeezer, tuple[ArtistaDeezer, ...], tuple[GeneroDeezer, ...]]:
    """GET /album/{id}: incluye el UPC, los artistas y los géneros del álbum, que no vienen en el track."""
    datos = await _get(http, f"/album/{album_id}")
    return album_desde_json(datos), _artistas(datos), _generos(datos)


async def obtener_track(http: httpx.AsyncClient, track_id: str) -> dict:
    return await _get(http, f"/track/{track_id}")
