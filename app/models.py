"""Modelos de las tablas (filas) y de las respuestas de la API.

Estos modelos NO son modelos de SQLAlchemy (no se usa el ORM): solo validan
datos. Las filas que devuelve conn.execute(text(...)).mappings() se convierten
con Usuario.model_validate(fila). Los modelos *Out son esquemas de respuesta.
"""

from datetime import date, datetime, timezone
from enum import Enum
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator


def _en_utc(valor: datetime) -> datetime:
    """Las columnas DATETIME guardan la hora UTC, pero MySQL las devuelve sin zona
    horaria. Se marcan como UTC para que la API las envíe con "+00:00" y el
    navegador no las interprete como hora local."""
    return valor.replace(tzinfo=timezone.utc) if valor.tzinfo is None else valor.astimezone(timezone.utc)


FechaUTC = Annotated[datetime, AfterValidator(_en_utc)]


# --- Filas de las tablas (reflejan el diagrama ER) -----------------------------


class Usuario(BaseModel):
    usuario_id: int  # PK
    spotify_id: str = Field(max_length=100)
    nombre_usuario: str = Field(max_length=50)
    foto_perfil_url: str | None = Field(default=None, max_length=2048)
    fecha_registro: FechaUTC


# --- Entrada / salida de la API -------------------------------------------------


class UsuarioOut(BaseModel):
    usuario_id: int
    spotify_id: str
    nombre_usuario: str
    foto_perfil_url: str | None
    fecha_registro: FechaUTC


class DisponibilidadNombreOut(BaseModel):
    nombre_usuario: str
    disponible: bool
    mensaje: str | None = None


class SesionOut(BaseModel):
    """Respuesta de POST /auth/sesion, POST /usuarios y GET /usuarios/me.

    - registrado=True: el usuario ya existe en USUARIO (`usuario` viene lleno).
    - registrado=False: es su primer inicio de sesión. Aún no hay fila en USUARIO;
      debe elegir su nombre de usuario (POST /usuarios). `nombre_sugerido` trae su
      nombre de Spotify y si está disponible o ya lo usa otra persona.
    """

    registrado: bool
    usuario: UsuarioOut | None
    nombre_sugerido: DisponibilidadNombreOut | None = None


class CierreSesionOut(BaseModel):
    """Respuesta de POST /auth/cerrar-sesion: el jam que se terminó, o null si no había uno activo."""

    jam_finalizado_id: int | None = None


# --- JAM -------------------------------------------------------------------------

class EstadoJam(str, Enum):
    ACTIVO = "ACTIVO"
    FINALIZADO = "FINALIZADO"


class Jam(BaseModel):
    """Fila de la tabla JAM."""

    jam_id: int  # PK
    nombre: str = Field(max_length=100)
    descripcion: str | None = Field(default=None, max_length=500)
    estado: EstadoJam
    fecha_inicio: FechaUTC
    fecha_fin: FechaUTC | None = None
    usuario_id: int  # FK -> usuario.usuario_id


class JamPaginaOut(BaseModel):
    """Una página de "Todos tus jams" (20 por página)."""

    pagina: int
    por_pagina: int
    total: int  # jams del usuario en total
    total_paginas: int
    jams: list["JamOut"]


class JamOut(Jam):
    # Calculado por el servidor para que el cronómetro del frontend no dependa
    # del reloj del navegador. Activo: ahora - inicio. Finalizado: fin - inicio.
    duracion_segundos: int


class JamUpdate(BaseModel):
    """PATCH /jams/{id}: solo se actualizan los campos enviados."""

    model_config = ConfigDict(str_strip_whitespace=True)

    nombre: str | None = Field(default=None, min_length=1, max_length=100)
    descripcion: str | None = Field(default=None, max_length=500)

    @field_validator("nombre")
    @classmethod
    def nombre_no_nulo(cls, valor: str | None) -> str:
        if valor is None:
            raise ValueError("El nombre no puede quedar vacío")
        return valor

    @field_validator("descripcion")
    @classmethod
    def descripcion_vacia_es_nula(cls, valor: str | None) -> str | None:
        return valor or None


# --- Catálogo musical (datos de Deezer) y LISTA_JAM --------------------------------


class Album(BaseModel):
    album_id: int  # PK
    deezer_id: str = Field(max_length=100)
    nombre: str = Field(max_length=255)
    upc: str | None = Field(default=None, max_length=20)
    cover_url: str | None = Field(default=None, max_length=500)
    fecha_lanzamiento: date | None = None


class Cancion(BaseModel):
    cancion_id: int  # PK
    deezer_id: str = Field(max_length=100)
    titulo: str = Field(max_length=255)
    isrc: str | None = Field(default=None, max_length=15)
    duration: int | None = None  # segundos
    fecha_lanzamiento: date | None = None


class Artista(BaseModel):
    artista_id: int  # PK
    deezer_id: str = Field(max_length=100)
    nombre: str = Field(max_length=200)
    imagen_url: str | None = Field(default=None, max_length=500)


class AlbumArtista(BaseModel):
    album_artista_id: int  # PK
    album_id: int  # FK -> album
    artista_id: int  # FK -> artista


class CancionArtista(BaseModel):
    cancion_artista_id: int  # PK
    cancion_id: int  # FK -> cancion
    artista_id: int  # FK -> artista


class Genero(BaseModel):
    """Fila de la tabla GENERO (géneros de Deezer)."""

    genero_id: int  # PK
    deezer_id: str = Field(max_length=100)
    nombre: str = Field(max_length=100)


class AlbumGenero(BaseModel):
    album_genero_id: int  # PK
    album_id: int  # FK -> album
    genero_id: int  # FK -> genero


class AlbumCancion(BaseModel):
    album_cancion_id: int  # PK
    album_id: int  # FK -> album
    cancion_id: int  # FK -> cancion


class ListaJam(BaseModel):
    lista_jam_id: int  # PK
    fecha_escucha: FechaUTC
    jam_id: int  # FK -> jam
    album_cancion_id: int  # FK -> album_cancion


class CancionSpotifyIn(BaseModel):
    """Canción detectada en Spotify por el frontend (de GET /me/player)."""

    model_config = ConfigDict(str_strip_whitespace=True)

    spotify_track_id: str = Field(pattern=r"^[0-9A-Za-z]{22}$")
    titulo: str = Field(min_length=1, max_length=300)
    artistas: list[Annotated[str, Field(max_length=200)]] = Field(default_factory=list, max_length=20)
    album: str | None = Field(default=None, max_length=300)
    isrc: str | None = Field(default=None, max_length=20)
    duracion_ms: int | None = Field(default=None, ge=0, le=86_400_000)

    @field_validator("isrc")
    @classmethod
    def normalizar_isrc(cls, valor: str | None) -> str | None:
        # Un ISRC tiene 12 caracteres alfanuméricos (a veces llega con guiones).
        if not valor:
            return None
        limpio = valor.replace("-", "").upper()
        return limpio if len(limpio) == 12 and limpio.isalnum() else None


class CancionJamOut(BaseModel):
    """Una fila de la lista de canciones del jam (sin repetidos)."""

    numero: int
    cancion_id: int
    titulo: str
    artistas: list[str]  # en orden: principal primero
    duration: int | None  # segundos
    album_id: int
    album_nombre: str
    cover_url: str | None
    fecha_escucha: FechaUTC  # primera vez que sonó durante el jam
    reproducciones: int


class CancionResumenOut(BaseModel):
    cancion_id: int
    titulo: str
    artistas: list[str]
    album_nombre: str
    cover_url: str | None
    duration: int | None


class RegistroCancionOut(BaseModel):
    registrada: bool
    # registrada: se agregó a LISTA_JAM
    # repetida: es la misma que la última registrada en el jam (no se duplica)
    # no_encontrada: no se encontró en Deezer (p. ej. archivo local)
    motivo: Literal["registrada", "repetida", "no_encontrada"]
    cancion: CancionResumenOut | None = None


# --- Nombre de usuario ------------------------------------------------------------

NOMBRE_USUARIO_MIN = 3
NOMBRE_USUARIO_MAX = 50  # VARCHAR(50)


def limpiar_nombre_usuario(valor: str) -> str:
    """Quita espacios sobrantes y valida longitud y caracteres. Lanza ValueError."""
    limpio = " ".join(valor.split())
    if len(limpio) < NOMBRE_USUARIO_MIN:
        raise ValueError(f"Debe tener al menos {NOMBRE_USUARIO_MIN} caracteres")
    if len(limpio) > NOMBRE_USUARIO_MAX:
        raise ValueError(f"Debe tener como máximo {NOMBRE_USUARIO_MAX} caracteres")
    if not limpio.isprintable():
        raise ValueError("Contiene caracteres no válidos")
    return limpio


class NombreUsuarioIn(BaseModel):
    nombre_usuario: str

    @field_validator("nombre_usuario")
    @classmethod
    def validar(cls, valor: str) -> str:
        return limpiar_nombre_usuario(valor)


# --- Métricas (RF-MET-001) ----------------------------------------------------------


class TopCancionOut(BaseModel):
    posicion: int
    cancion_id: int
    titulo: str
    artistas: list[str]
    album_nombre: str  # álbum de la escucha más reciente
    cover_url: str | None
    duration: int | None
    reproducciones: int


class TopAlbumOut(BaseModel):
    posicion: int
    album_id: int
    nombre: str
    artistas: list[str]
    cover_url: str | None
    reproducciones: int


class TopArtistaOut(BaseModel):
    posicion: int
    artista_id: int
    nombre: str
    imagen_url: str | None
    reproducciones: int


class TopGeneroOut(BaseModel):
    posicion: int
    genero_id: int
    nombre: str
    reproducciones: int


class PeriodoOut(BaseModel):
    dias: int
    desde: datetime
    hasta: datetime


class TopResumenOut(PeriodoOut):
    canciones: list[TopCancionOut]
    artistas: list[TopArtistaOut]
    albumes: list[TopAlbumOut]
    generos: list[TopGeneroOut]


class ResumenEscuchasOut(PeriodoOut):
    """Cuántas canciones, artistas, álbumes y géneros distintos ha escuchado el
    usuario en sus jams durante el periodo (últimos 30 días)."""

    canciones: int
    artistas: int
    albumes: int
    generos: int


class TopListaOut(PeriodoOut):
    tipo: Literal["canciones", "artistas", "albumes", "generos"]
    items: list[TopCancionOut] | list[TopArtistaOut] | list[TopAlbumOut] | list[TopGeneroOut]


JamPaginaOut.model_rebuild()  # JamOut se define después
