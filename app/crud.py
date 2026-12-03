"""Operaciones sobre las tablas de la base de datos (MySQL 8).

Cada función recibe `conn`, una conexión de SQLAlchemy abierta por el endpoint
(`engine.connect()` para leer o `engine.begin()` para una transacción), y
ejecuta SQL nativo (sin modelos ORM):

    fila = conn.execute(
        text("SELECT * FROM usuario WHERE spotify_id = :spotify_id"),
        {"spotify_id": spotify_id},
    ).mappings().first()

Cómo se leen los resultados de conn.execute(...):
- .mappings().first()  → una fila como dict, o None si no hay
- .mappings().one()    → una fila como dict (error si no hay exactamente una)
- .mappings().all()    → lista de dicts
- .scalar()            → el primer valor de la primera fila, o None
- .scalars().all()     → lista con la primera columna de cada fila
- .lastrowid           → id generado por el último INSERT (= LAST_INSERT_ID())
- .rowcount            → cuántas filas cambió un UPDATE
Las filas se convierten a los modelos Pydantic: Usuario.model_validate(fila).

Notas de MySQL:
- MySQL no tiene RETURNING: tras un INSERT, resultado.lastrowid da el id
  generado. Si Python ya conoce el resto de la fila, la arma él mismo; si MySQL
  pone valores (DEFAULT CURRENT_TIMESTAMP), se lee con un SELECT por su id.
- "Devolver la que ya existe o insertarla" (catálogo): SELECT por la columna
  UNIQUE y, si no hay fila, INSERT (ver _obtener_o_crear).
- "Insertar si no existe" (tablas de relación): INSERT IGNORE INTO ...
- Fechas: columnas DATETIME en UTC. El servidor usa time_zone '+00:00'
  (ver docker/mysql/my.cnf), así que NOW() y CURRENT_TIMESTAMP están en UTC.
  Desde Python se envían objetos datetime sin zona horaria (en UTC).
- Si se viola un UNIQUE, SQLAlchemy lanza sqlalchemy.exc.IntegrityError con
  error.orig.args[0] == 1062 (Duplicate entry); una FOREIGN KEY inválida, 1452.
- SELECT ... FOR UPDATE bloquea esas filas hasta el COMMIT de la transacción.
- Comparaciones de texto con la collation por defecto utf8mb4_0900_ai_ci: sin
  distinguir mayúsculas ni acentos ("José" = "jose"). spotify_id usa
  utf8mb4_bin, porque los ID de Spotify sí distinguen mayúsculas.
"""

from dataclasses import asdict
from datetime import datetime

from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

from .auth import SpotifyUser
from .deezer import AlbumDeezer, ArtistaDeezer, CancionDeezer, GeneroDeezer
from .models import (
    Album,
    AlbumCancion,
    Artista,
    Cancion,
    CancionJamOut,
    DisponibilidadNombreOut,
    Genero,
    Jam,
    ResumenEscuchasOut,
    TopAlbumOut,
    TopArtistaOut,
    TopCancionOut,
    TopGeneroOut,
    Usuario,
    limpiar_nombre_usuario,
)


def _es_duplicado(error: IntegrityError, restriccion: str) -> bool:
    """¿El error es esa restricción UNIQUE violada (1062)?

    El mensaje de MySQL la nombra: "Duplicate entry 'x' for key 'usuario.nombre_usuario'".
    """
    args = getattr(error.orig, "args", ())
    return len(args) >= 2 and args[0] == 1062 and f".{restriccion}'" in str(args[1])


def _sin_zona(fecha: datetime) -> datetime:
    """Las columnas DATETIME no guardan zona horaria: se envía la hora UTC sin ella."""
    return fecha.replace(tzinfo=None)


# =============================================================================
# Tabla USUARIO
# =============================================================================


def _leer_usuario(conn: Connection, usuario_id: int) -> Usuario:
    fila = conn.execute(
        text("SELECT * FROM usuario WHERE usuario_id = :usuario_id"),
        {"usuario_id": usuario_id},
    ).mappings().one()
    return Usuario.model_validate(fila)


def obtener_usuario_por_spotify_id(conn: Connection, spotify_id: str) -> Usuario | None:
    # spotify_id es UNIQUE: a lo sumo una fila.
    fila = conn.execute(
        text("SELECT * FROM usuario WHERE spotify_id = :spotify_id"),
        {"spotify_id": spotify_id},
    ).mappings().first()
    return Usuario.model_validate(fila) if fila else None


def nombre_usuario_disponible(conn: Connection, nombre: str, excluir_usuario_id: int | None = None) -> bool:
    """True si ningún otro usuario tiene ese nombre (el propio usuario se excluye)."""
    # Con la collation utf8mb4_0900_ai_ci, "=" ya ignora mayúsculas y acentos.
    # nombre_usuario es UNIQUE: a lo sumo un usuario lo tiene.
    dueno = conn.execute(
        text("SELECT usuario_id FROM usuario WHERE nombre_usuario = :nombre"),
        {"nombre": nombre},
    ).scalar()
    # Libre si nadie lo tiene o si es del propio usuario (su nombre actual con
    # otras mayúsculas o acentos). excluir_usuario_id es None si aún no se registró.
    return dueno is None or dueno == excluir_usuario_id


class NombreIgualAlActual(ValueError):
    pass


class NombreEnUso(ValueError):
    pass


def actualizar_nombre_usuario(conn: Connection, usuario: Usuario, nombre_usuario: str) -> Usuario:
    """Cambia el nombre de usuario.

    Lanza NombreIgualAlActual si es exactamente el que ya tiene, y NombreEnUso
    si ya lo usa otro usuario.
    """
    # `usuario` ya viene cargado por el endpoint: Python compara su nombre actual
    # con "==" (exacto: "josé" y "José" son distintos, aunque MySQL los considere
    # iguales con su collation).
    if usuario.nombre_usuario == nombre_usuario:
        raise NombreIgualAlActual("ya es el nombre actual")

    # No hace falta comprobar antes si el nombre está libre: el UNIQUE de
    # nombre_usuario hace fallar el UPDATE (error 1062) si otro usuario lo tiene.
    try:
        conn.execute(
            text("UPDATE usuario SET nombre_usuario = :nombre_usuario WHERE usuario_id = :usuario_id"),
            {"nombre_usuario": nombre_usuario, "usuario_id": usuario.usuario_id},
        )
    except IntegrityError as error:
        if _es_duplicado(error, "nombre_usuario"):
            raise NombreEnUso("nombre_usuario en uso") from error
        raise
    return _leer_usuario(conn, usuario.usuario_id)


def _foto_mas_grande(user: SpotifyUser) -> str | None:
    if not user.images:
        return None
    imagen = max(user.images, key=lambda img: img.width or 0)
    # foto_perfil_url es VARCHAR(2048): una URL más larga no serviría recortada.
    return imagen.url if len(imagen.url) <= 2048 else None


def nombre_de_spotify(user: SpotifyUser) -> str:
    """Nombre que se propone al registrarse: el display_name de Spotify (o su id).

    No se consulta la BD; solo se quitan los espacios sobrantes.
    """
    return " ".join((user.display_name or "").split()) or user.id


def disponibilidad_nombre(conn: Connection, nombre: str, usuario: Usuario | None) -> DisponibilidadNombreOut:
    """¿Puede `usuario` usar este nombre? `usuario` es None si aún no se registró.

    - Debe cumplir las reglas de formato (3 a 50 caracteres, sin caracteres raros).
    - Un usuario registrado no puede "cambiar" a su mismo nombre idéntico.
    - No puede usarlo otra persona (sin distinguir mayúsculas ni acentos).
    """
    try:
        limpio = limpiar_nombre_usuario(nombre)
    except ValueError as error:
        return DisponibilidadNombreOut(nombre_usuario=" ".join(nombre.split()), disponible=False, mensaje=str(error))

    if usuario is not None and limpio == usuario.nombre_usuario:
        return DisponibilidadNombreOut(
            nombre_usuario=limpio, disponible=False, mensaje="Ese ya es tu nombre de usuario actual"
        )

    disponible = nombre_usuario_disponible(conn, limpio, excluir_usuario_id=usuario.usuario_id if usuario else None)
    return DisponibilidadNombreOut(
        nombre_usuario=limpio,
        disponible=disponible,
        mensaje=None if disponible else "Ese nombre de usuario ya está en uso",
    )


class UsuarioYaRegistrado(ValueError):
    pass


def registrar_usuario(conn: Connection, user: SpotifyUser, nombre_usuario: str) -> Usuario:
    """Primer inicio de sesión: crea el USUARIO con el nombre que eligió.

    Lanza UsuarioYaRegistrado si esa cuenta de Spotify ya tiene usuario, y
    NombreEnUso si otra persona ya usa ese nombre.
    """
    # fecha_registro toma DEFAULT CURRENT_TIMESTAMP. No hace falta consultar
    # antes: si la cuenta ya está registrada falla el UNIQUE de spotify_id, y si
    # otra persona usa el nombre, el de nombre_usuario (error 1062). Python
    # distingue los dos casos por el nombre de la restricción que trae el error.
    try:
        resultado = conn.execute(
            text("""
                INSERT INTO usuario (spotify_id, nombre_usuario, foto_perfil_url)
                VALUES (:spotify_id, :nombre_usuario, :foto_perfil_url)
            """),
            {"spotify_id": user.id, "nombre_usuario": nombre_usuario, "foto_perfil_url": _foto_mas_grande(user)},
        )
    except IntegrityError as error:
        if _es_duplicado(error, "spotify_id"):
            raise UsuarioYaRegistrado("ya registrado") from error
        if _es_duplicado(error, "nombre_usuario"):
            raise NombreEnUso("nombre_usuario en uso") from error
        raise
    # La fila se lee porque fecha_registro la pone MySQL.
    return _leer_usuario(conn, resultado.lastrowid)


def actualizar_foto_usuario(conn: Connection, usuario: Usuario, user: SpotifyUser) -> Usuario:
    """Al volver a iniciar sesión solo se actualiza la foto (si cambió en Spotify).

    El nombre_usuario es del usuario: lo eligió al registrarse y se edita en la
    app; nunca se sobrescribe con el de Spotify.
    """
    foto = _foto_mas_grande(user)
    if usuario.foto_perfil_url == foto:
        return usuario
    conn.execute(
        text("UPDATE usuario SET foto_perfil_url = :foto WHERE usuario_id = :usuario_id"),
        {"foto": foto, "usuario_id": usuario.usuario_id},
    )
    return _leer_usuario(conn, usuario.usuario_id)


# =============================================================================
# Tabla JAM
# =============================================================================


JAMS_POR_PAGINA = 20  # "Todos tus jams"


def _leer_jam(conn: Connection, jam_id: int) -> Jam:
    fila = conn.execute(
        text("SELECT * FROM jam WHERE jam_id = :jam_id"),
        {"jam_id": jam_id},
    ).mappings().one()
    return Jam.model_validate(fila)


def ultimos5_jams(conn: Connection, usuario_id: int) -> list[Jam]:
    """Los 5 jams más recientes del usuario (pantalla principal)."""
    filas = conn.execute(
        text("""
            SELECT * FROM jam
            WHERE usuario_id = :usuario_id
            ORDER BY fecha_inicio DESC, jam_id DESC
            LIMIT 5
        """),
        {"usuario_id": usuario_id},
    ).mappings().all()
    return [Jam.model_validate(f) for f in filas]


def pagina_de_jams(conn: Connection, usuario_id: int, pagina: int) -> list[Jam]:
    """Una página de 20 jams del usuario, del más reciente al más antiguo ("Todos tus jams").

    pagina empieza en 1: la 1 son los jams 1-20, la 2 los 21-40, etc.
    """
    # El desempate jam_id DESC hace el orden estable: ningún jam se repite ni se
    # salta entre páginas aunque dos empiecen en el mismo instante.
    filas = conn.execute(
        text("""
            SELECT * FROM jam
            WHERE usuario_id = :usuario_id
            ORDER BY fecha_inicio DESC, jam_id DESC
            LIMIT 20 OFFSET :offset
        """),
        {"usuario_id": usuario_id, "offset": (pagina - 1) * JAMS_POR_PAGINA},
    ).mappings().all()
    return [Jam.model_validate(f) for f in filas]


def contar_jams(conn: Connection, usuario_id: int) -> int:
    """Total de jams del usuario (para saber cuántas páginas hay)."""
    return conn.execute(
        text("SELECT COUNT(*) FROM jam WHERE usuario_id = :usuario_id"),
        {"usuario_id": usuario_id},
    ).scalar()


def obtener_jam_de_usuario(conn: Connection, jam_id: int, usuario_id: int, *, bloquear: bool = False) -> Jam | None:
    """Devuelve el jam solo si pertenece al usuario (si no, None: no se revela que existe).

    bloquear=True agrega FOR UPDATE: dentro de una transacción, el jam queda
    bloqueado hasta el COMMIT (para modificarlo sin que otra petición lo cambie a la vez).
    """
    sql = "SELECT * FROM jam WHERE jam_id = :jam_id AND usuario_id = :usuario_id"
    if bloquear:
        sql += " FOR UPDATE"
    fila = conn.execute(text(sql), {"jam_id": jam_id, "usuario_id": usuario_id}).mappings().first()
    return Jam.model_validate(fila) if fila else None


def obtener_jam_activo(conn: Connection, usuario_id: int) -> Jam | None:
    # uq_jam_un_activo_por_usuario garantiza que hay a lo sumo uno.
    fila = conn.execute(
        text("SELECT * FROM jam WHERE usuario_id = :usuario_id AND estado = 'ACTIVO'"),
        {"usuario_id": usuario_id},
    ).mappings().first()
    return Jam.model_validate(fila) if fila else None


class YaHayJamActivo(ValueError):
    pass


def crear_jam(conn: Connection, usuario_id: int) -> Jam:
    """Crea un jam ACTIVO con nombre genérico "Jam #<jam_id>".

    Lanza YaHayJamActivo si el usuario ya tiene uno (lo impide el UNIQUE de
    uq_jam_un_activo_por_usuario, aunque dos peticiones lleguen a la vez).
    """
    # estado y fecha_inicio toman sus DEFAULT ('ACTIVO' y CURRENT_TIMESTAMP). El
    # nombre usa el propio id autoincremental, que no se conoce hasta insertar.
    try:
        resultado = conn.execute(
            text("INSERT INTO jam (nombre, usuario_id) VALUES ('', :usuario_id)"),
            {"usuario_id": usuario_id},
        )
    except IntegrityError as error:
        if _es_duplicado(error, "uq_jam_un_activo_por_usuario"):
            raise YaHayJamActivo("ya hay un jam activo") from error
        raise
    jam_id = resultado.lastrowid
    conn.execute(
        text("UPDATE jam SET nombre = CONCAT('Jam #', jam_id) WHERE jam_id = :jam_id"),
        {"jam_id": jam_id},
    )
    return _leer_jam(conn, jam_id)


def actualizar_jam(conn: Connection, jam_id: int, cambios: dict) -> Jam:
    """Actualiza solo las columnas presentes en `cambios` (nombre, descripcion)."""
    columnas_permitidas = {"nombre", "descripcion"}
    assert cambios and set(cambios) <= columnas_permitidas, cambios

    # Los nombres de columna van en el texto del SQL (no pueden ser parámetros);
    # es seguro porque el assert de arriba solo permite nombre y descripcion.
    asignaciones = ", ".join(f"{columna} = :{columna}" for columna in cambios)
    conn.execute(
        text(f"UPDATE jam SET {asignaciones} WHERE jam_id = :jam_id"),
        {**cambios, "jam_id": jam_id},
    )
    return _leer_jam(conn, jam_id)


def finalizar_jam(conn: Connection, jam_id: int) -> Jam:
    # "AND estado = 'ACTIVO'" evita terminar dos veces el mismo jam (si ya estaba
    # finalizado, no cambia nada y conserva su fecha_fin).
    conn.execute(
        text("""
            UPDATE jam SET estado = 'FINALIZADO', fecha_fin = CURRENT_TIMESTAMP
            WHERE jam_id = :jam_id AND estado = 'ACTIVO'
        """),
        {"jam_id": jam_id},
    )
    return _leer_jam(conn, jam_id)


def finalizar_jam_activo(conn: Connection, usuario_id: int) -> Jam | None:
    """Termina el jam ACTIVO del usuario (al cerrar sesión). None si no tenía ninguno."""
    # En la misma transacción. FOR UPDATE bloquea la fila hasta el COMMIT, así
    # que una canción que se registre al mismo tiempo espera y luego ve el jam
    # FINALIZADO. uq_jam_un_activo_por_usuario garantiza que hay a lo sumo uno.
    jam_id = conn.execute(
        text("""
            SELECT jam_id FROM jam
            WHERE usuario_id = :usuario_id AND estado = 'ACTIVO'
            FOR UPDATE
        """),
        {"usuario_id": usuario_id},
    ).scalar()
    if jam_id is None:
        return None
    return finalizar_jam(conn, jam_id)


# =============================================================================
# Tablas ALBUM, CANCION y ALBUM_CANCION (catálogo con datos de Deezer)
# =============================================================================


def _obtener_o_crear(conn: Connection, *, buscar: str, insertar: str, clave: dict, valores: dict,
                     columna_id: str, restriccion: str) -> dict:
    """Devuelve la fila que tiene `clave` (sus columnas UNIQUE); si no existe, la inserta.

    1) SELECT por la clave. Si la fila ya existe, se devuelve.
    2) Si no, INSERT. resultado.lastrowid da el id nuevo y Python arma la fila
       con ese id y los valores que acaba de insertar.
    3) Si otra petición insertó la misma fila al mismo tiempo, el UNIQUE rechaza
       el INSERT (error 1062). Se vuelve a buscar con FOR SHARE: un SELECT normal
       sigue viendo la base como estaba en la primera lectura de la transacción
       y no encontraría la fila nueva; con FOR SHARE se lee la versión confirmada.
    """
    fila = conn.execute(text(buscar), clave).mappings().first()
    if fila:
        return dict(fila)
    try:
        resultado = conn.execute(text(insertar), valores)
    except IntegrityError as error:
        if not _es_duplicado(error, restriccion):
            raise
        return dict(conn.execute(text(buscar + " FOR SHARE"), clave).mappings().one())
    return {columna_id: resultado.lastrowid, **valores}


def obtener_album_por_deezer_id(conn: Connection, deezer_id: str) -> Album | None:
    fila = conn.execute(
        text("SELECT * FROM album WHERE deezer_id = :deezer_id"),
        {"deezer_id": deezer_id},
    ).mappings().first()
    return Album.model_validate(fila) if fila else None


def obtener_o_crear_album(conn: Connection, album: AlbumDeezer) -> Album:
    # deezer_id es UNIQUE: cada álbum se guarda una sola vez.
    fila = _obtener_o_crear(
        conn,
        buscar="SELECT * FROM album WHERE deezer_id = :deezer_id",
        insertar="""
            INSERT INTO album (deezer_id, nombre, upc, cover_url, fecha_lanzamiento)
            VALUES (:deezer_id, :nombre, :upc, :cover_url, :fecha_lanzamiento)
        """,
        clave={"deezer_id": album.deezer_id},
        valores=asdict(album),  # fecha_lanzamiento es un date: PyMySQL lo envía como DATE
        columna_id="album_id",
        restriccion="deezer_id",
    )
    return Album.model_validate(fila)


def obtener_o_crear_cancion(conn: Connection, cancion: CancionDeezer) -> Cancion:
    # deezer_id es UNIQUE: cada canción se guarda una sola vez.
    fila = _obtener_o_crear(
        conn,
        buscar="SELECT * FROM cancion WHERE deezer_id = :deezer_id",
        insertar="""
            INSERT INTO cancion (deezer_id, titulo, isrc, duration, fecha_lanzamiento)
            VALUES (:deezer_id, :titulo, :isrc, :duration, :fecha_lanzamiento)
        """,
        clave={"deezer_id": cancion.deezer_id},
        valores=asdict(cancion),
        columna_id="cancion_id",
        restriccion="deezer_id",
    )
    return Cancion.model_validate(fila)


def obtener_o_crear_album_cancion(conn: Connection, album_id: int, cancion_id: int) -> AlbumCancion:
    # (album_id, cancion_id) es UNIQUE (uq_album_cancion): evita duplicados. Las
    # FOREIGN KEY rechazan un álbum o una canción que no existan (error 1452).
    ids = {"album_id": album_id, "cancion_id": cancion_id}
    fila = _obtener_o_crear(
        conn,
        buscar="SELECT * FROM album_cancion WHERE album_id = :album_id AND cancion_id = :cancion_id",
        insertar="INSERT INTO album_cancion (album_id, cancion_id) VALUES (:album_id, :cancion_id)",
        clave=ids,
        valores=ids,
        columna_id="album_cancion_id",
        restriccion="uq_album_cancion",
    )
    return AlbumCancion.model_validate(fila)


# =============================================================================
# Tablas ARTISTA, ALBUM_ARTISTA y CANCION_ARTISTA
# =============================================================================


def obtener_o_crear_artista(conn: Connection, artista: ArtistaDeezer) -> Artista:
    # deezer_id es UNIQUE: cada artista se guarda una sola vez.
    fila = _obtener_o_crear(
        conn,
        buscar="SELECT * FROM artista WHERE deezer_id = :deezer_id",
        insertar="INSERT INTO artista (deezer_id, nombre, imagen_url) VALUES (:deezer_id, :nombre, :imagen_url)",
        clave={"deezer_id": artista.deezer_id},
        valores=asdict(artista),
        columna_id="artista_id",
        restriccion="deezer_id",
    )
    return Artista.model_validate(fila)


def vincular_album_artista(conn: Connection, album_id: int, artista_id: int) -> None:
    # uq_album_artista (album_id, artista_id) evita duplicados; IGNORE no falla si ya existe.
    conn.execute(
        text("INSERT IGNORE INTO album_artista (album_id, artista_id) VALUES (:album_id, :artista_id)"),
        {"album_id": album_id, "artista_id": artista_id},
    )


def vincular_cancion_artista(conn: Connection, cancion_id: int, artista_id: int) -> None:
    # uq_cancion_artista (cancion_id, artista_id) evita duplicados; IGNORE no falla si ya existe.
    conn.execute(
        text("INSERT IGNORE INTO cancion_artista (cancion_id, artista_id) VALUES (:cancion_id, :artista_id)"),
        {"cancion_id": cancion_id, "artista_id": artista_id},
    )


def nombres_artistas_de_cancion(conn: Connection, cancion_id: int) -> list[str]:
    """Nombres de los artistas de la canción, en el orden en que se guardaron (principal primero)."""
    return list(
        conn.execute(
            text("""
                SELECT ar.nombre
                FROM cancion_artista AS ca
                INNER JOIN artista AS ar ON ar.artista_id = ca.artista_id
                WHERE ca.cancion_id = :cancion_id
                ORDER BY ca.cancion_artista_id
            """),
            {"cancion_id": cancion_id},
        ).scalars().all()
    )


def nombres_artistas_de_album(conn: Connection, album_id: int) -> list[str]:
    """Nombres de los artistas del álbum, en el orden en que se guardaron."""
    return list(
        conn.execute(
            text("""
                SELECT ar.nombre
                FROM album_artista AS aa
                INNER JOIN artista AS ar ON ar.artista_id = aa.artista_id
                WHERE aa.album_id = :album_id
                ORDER BY aa.album_artista_id
            """),
            {"album_id": album_id},
        ).scalars().all()
    )


# =============================================================================
# Tablas GENERO y ALBUM_GENERO
# =============================================================================
#
# En Deezer el género es del ÁLBUM (GET /album/{id} → genres.data), por eso la
# relación es ALBUM_GENERO. El género de una canción es el de su álbum.


def obtener_o_crear_genero(conn: Connection, genero: GeneroDeezer) -> Genero:
    # deezer_id es UNIQUE: cada género se guarda una sola vez.
    fila = _obtener_o_crear(
        conn,
        buscar="SELECT * FROM genero WHERE deezer_id = :deezer_id",
        insertar="INSERT INTO genero (deezer_id, nombre) VALUES (:deezer_id, :nombre)",
        clave={"deezer_id": genero.deezer_id},
        valores=asdict(genero),
        columna_id="genero_id",
        restriccion="deezer_id",
    )
    return Genero.model_validate(fila)


def vincular_album_genero(conn: Connection, album_id: int, genero_id: int) -> None:
    # uq_album_genero (album_id, genero_id) evita duplicados; IGNORE no falla si ya existe.
    conn.execute(
        text("INSERT IGNORE INTO album_genero (album_id, genero_id) VALUES (:album_id, :genero_id)"),
        {"album_id": album_id, "genero_id": genero_id},
    )


# =============================================================================
# Tabla LISTA_JAM
# =============================================================================


def ultima_cancion_de_jam(conn: Connection, jam_id: int) -> int | None:
    """cancion_id de la última canción registrada en el jam (o None)."""
    return conn.execute(
        text("""
            SELECT ac.cancion_id
            FROM lista_jam AS lj
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            WHERE lj.jam_id = :jam_id
            ORDER BY lj.fecha_escucha DESC, lj.lista_jam_id DESC
            LIMIT 1
        """),
        {"jam_id": jam_id},
    ).scalar()


def agregar_a_lista_jam(conn: Connection, jam_id: int, album_cancion_id: int) -> int:
    """Registra la escucha y devuelve su lista_jam_id."""
    # fecha_escucha toma DEFAULT CURRENT_TIMESTAMP. Las FOREIGN KEY de lista_jam
    # rechazan un jam o una versión de canción que no existan (error 1452).
    resultado = conn.execute(
        text("INSERT INTO lista_jam (jam_id, album_cancion_id) VALUES (:jam_id, :album_cancion_id)"),
        {"jam_id": jam_id, "album_cancion_id": album_cancion_id},
    )
    return resultado.lastrowid


def listar_canciones_de_jam(conn: Connection, jam_id: int) -> list[CancionJamOut]:
    """Canciones del jam sin repetidos, en el orden en que sonaron por primera vez.

    Si una canción sonó varias veces se muestra una sola vez, con la fecha y el
    álbum de la primera escucha, y el total de reproducciones.
    """
    # Todas las escuchas del jam, de la más antigua a la más reciente. Python se
    # queda con la primera escucha de cada canción y cuenta las demás.
    escuchas = conn.execute(
        text("""
            SELECT lj.fecha_escucha, c.cancion_id, c.titulo, c.duration,
                   a.album_id, a.nombre AS album_nombre, a.cover_url
            FROM lista_jam AS lj
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN cancion AS c        ON c.cancion_id = ac.cancion_id
            INNER JOIN album AS a          ON a.album_id = ac.album_id
            WHERE lj.jam_id = :jam_id
            ORDER BY lj.fecha_escucha, lj.lista_jam_id
        """),
        {"jam_id": jam_id},
    ).mappings().all()

    canciones: dict[int, dict] = {}  # cancion_id → fila (en orden de primera escucha)
    for escucha in escuchas:
        if escucha["cancion_id"] in canciones:
            canciones[escucha["cancion_id"]]["reproducciones"] += 1
        else:
            canciones[escucha["cancion_id"]] = {**escucha, "numero": len(canciones) + 1, "reproducciones": 1}
    return [
        CancionJamOut.model_validate({**fila, "artistas": nombres_artistas_de_cancion(conn, fila["cancion_id"])})
        for fila in canciones.values()
    ]


# =============================================================================
# Métricas (RF-MET-001): top de canciones, álbumes, artistas y géneros
# =============================================================================
#
# Son 8 consultas distintas: top 5 (pantalla principal) y top 20 (pantalla de
# cada top) de canciones, álbumes, artistas y géneros.
#
#   top5_canciones   top20_canciones
#   top5_albumes     top20_albumes
#   top5_artistas    top20_artistas
#   top5_generos     top20_generos
#
# Se cuenta cada escucha registrada en LISTA_JAM que cumpla:
#   - pertenece a un jam FINALIZADO del usuario, y
#   - su fecha_escucha está dentro del periodo (últimos 30 días).
# En empate gana la que se escuchó más recientemente y, si sigue el empate, el id
# menor (sin ese último criterio, MySQL puede devolver los empates en cualquier orden).
#
# Todas parten del mismo filtro:
#
#   FROM lista_jam AS lj
#   INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
#   INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
#   WHERE j.usuario_id = :usuario_id
#     AND j.estado = 'FINALIZADO'
#     AND lj.fecha_escucha >= :desde
#
# :desde es el inicio del periodo (hace 30 días) que calcula el endpoint; se
# envía como datetime en UTC sin zona horaria. Equivale a
# NOW() - INTERVAL 30 DAY, pero así el periodo de la respuesta (desde / hasta)
# coincide exactamente con el de la consulta.
#
# Las filas llegan ya ordenadas: Python numera las posiciones (1, 2, 3...) y
# completa los artistas de cada canción o álbum con otra consulta.


def _con_posicion(filas) -> list[dict]:
    """Agrega la posición en el top: la fila 1 es la posición 1, y así."""
    return [{**fila, "posicion": posicion} for posicion, fila in enumerate(filas, start=1)]


# --- Canciones ---------------------------------------------------------------
# Se muestra el álbum de la escucha más reciente de cada canción (una misma
# canción puede estar en varios álbumes).


def album_de_ultima_escucha(conn: Connection, usuario_id: int, cancion_id: int, desde: datetime) -> dict:
    """Nombre y portada del álbum con el que se escuchó la canción la última vez
    (entre las escuchas que cuentan para el top)."""
    return conn.execute(
        text("""
            SELECT a.nombre, a.cover_url
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN album AS a          ON a.album_id = ac.album_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
              AND ac.cancion_id = :cancion_id
            ORDER BY lj.fecha_escucha DESC, lj.lista_jam_id DESC
            LIMIT 1
        """),
        {"usuario_id": usuario_id, "cancion_id": cancion_id, "desde": _sin_zona(desde)},
    ).mappings().one()


def _top_canciones(conn: Connection, usuario_id: int, desde: datetime, filas) -> list[TopCancionOut]:
    """Completa cada canción del top con el álbum de su última escucha y sus artistas."""
    resultado = []
    for fila in _con_posicion(filas):
        album = album_de_ultima_escucha(conn, usuario_id, fila["cancion_id"], desde)
        resultado.append(
            TopCancionOut.model_validate({
                **fila,
                "album_nombre": album["nombre"],
                "cover_url": album["cover_url"],
                "artistas": nombres_artistas_de_cancion(conn, fila["cancion_id"]),
            })
        )
    return resultado


def top5_canciones(conn: Connection, usuario_id: int, desde: datetime) -> list[TopCancionOut]:
    """Top 5 de canciones (pantalla principal)."""
    filas = conn.execute(
        text("""
            SELECT c.cancion_id, c.titulo, c.duration,
                   COUNT(*)              AS reproducciones,
                   MAX(lj.fecha_escucha) AS ultima_escucha
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN cancion AS c        ON c.cancion_id = ac.cancion_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
            GROUP BY c.cancion_id, c.titulo, c.duration
            ORDER BY reproducciones DESC, ultima_escucha DESC, c.cancion_id
            LIMIT 5
        """),
        {"usuario_id": usuario_id, "desde": _sin_zona(desde)},
    ).mappings().all()
    return _top_canciones(conn, usuario_id, desde, filas)


def top20_canciones(conn: Connection, usuario_id: int, desde: datetime) -> list[TopCancionOut]:
    """Top 20 de canciones (pantalla /top/canciones)."""
    filas = conn.execute(
        text("""
            SELECT c.cancion_id, c.titulo, c.duration,
                   COUNT(*)              AS reproducciones,
                   MAX(lj.fecha_escucha) AS ultima_escucha
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN cancion AS c        ON c.cancion_id = ac.cancion_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
            GROUP BY c.cancion_id, c.titulo, c.duration
            ORDER BY reproducciones DESC, ultima_escucha DESC, c.cancion_id
            LIMIT 20
        """),
        {"usuario_id": usuario_id, "desde": _sin_zona(desde)},
    ).mappings().all()
    return _top_canciones(conn, usuario_id, desde, filas)


# --- Álbumes -----------------------------------------------------------------


def _top_albumes(conn: Connection, filas) -> list[TopAlbumOut]:
    """Completa cada álbum del top con sus artistas."""
    return [
        TopAlbumOut.model_validate({**fila, "artistas": nombres_artistas_de_album(conn, fila["album_id"])})
        for fila in _con_posicion(filas)
    ]


def top5_albumes(conn: Connection, usuario_id: int, desde: datetime) -> list[TopAlbumOut]:
    """Top 5 de álbumes (pantalla principal)."""
    filas = conn.execute(
        text("""
            SELECT a.album_id, a.nombre, a.cover_url,
                   COUNT(*)              AS reproducciones,
                   MAX(lj.fecha_escucha) AS ultima_escucha
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN album AS a          ON a.album_id = ac.album_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
            GROUP BY a.album_id, a.nombre, a.cover_url
            ORDER BY reproducciones DESC, ultima_escucha DESC, a.album_id
            LIMIT 5
        """),
        {"usuario_id": usuario_id, "desde": _sin_zona(desde)},
    ).mappings().all()
    return _top_albumes(conn, filas)


def top20_albumes(conn: Connection, usuario_id: int, desde: datetime) -> list[TopAlbumOut]:
    """Top 20 de álbumes (pantalla /top/albumes)."""
    filas = conn.execute(
        text("""
            SELECT a.album_id, a.nombre, a.cover_url,
                   COUNT(*)              AS reproducciones,
                   MAX(lj.fecha_escucha) AS ultima_escucha
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN album AS a          ON a.album_id = ac.album_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
            GROUP BY a.album_id, a.nombre, a.cover_url
            ORDER BY reproducciones DESC, ultima_escucha DESC, a.album_id
            LIMIT 20
        """),
        {"usuario_id": usuario_id, "desde": _sin_zona(desde)},
    ).mappings().all()
    return _top_albumes(conn, filas)


# --- Artistas ----------------------------------------------------------------
# Cada escucha suma 1 a cada artista de la canción (p. ej. un featuring cuenta para ambos).


def top5_artistas(conn: Connection, usuario_id: int, desde: datetime) -> list[TopArtistaOut]:
    """Top 5 de artistas (pantalla principal)."""
    filas = conn.execute(
        text("""
            SELECT ar.artista_id, ar.nombre, ar.imagen_url,
                   COUNT(*)              AS reproducciones,
                   MAX(lj.fecha_escucha) AS ultima_escucha
            FROM lista_jam AS lj
            INNER JOIN jam AS j              ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac   ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN cancion_artista AS ca ON ca.cancion_id = ac.cancion_id
            INNER JOIN artista AS ar         ON ar.artista_id = ca.artista_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
            GROUP BY ar.artista_id, ar.nombre, ar.imagen_url
            ORDER BY reproducciones DESC, ultima_escucha DESC, ar.artista_id
            LIMIT 5
        """),
        {"usuario_id": usuario_id, "desde": _sin_zona(desde)},
    ).mappings().all()
    return [TopArtistaOut.model_validate(f) for f in _con_posicion(filas)]


def top20_artistas(conn: Connection, usuario_id: int, desde: datetime) -> list[TopArtistaOut]:
    """Top 20 de artistas (pantalla /top/artistas)."""
    filas = conn.execute(
        text("""
            SELECT ar.artista_id, ar.nombre, ar.imagen_url,
                   COUNT(*)              AS reproducciones,
                   MAX(lj.fecha_escucha) AS ultima_escucha
            FROM lista_jam AS lj
            INNER JOIN jam AS j              ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac   ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN cancion_artista AS ca ON ca.cancion_id = ac.cancion_id
            INNER JOIN artista AS ar         ON ar.artista_id = ca.artista_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
            GROUP BY ar.artista_id, ar.nombre, ar.imagen_url
            ORDER BY reproducciones DESC, ultima_escucha DESC, ar.artista_id
            LIMIT 20
        """),
        {"usuario_id": usuario_id, "desde": _sin_zona(desde)},
    ).mappings().all()
    return [TopArtistaOut.model_validate(f) for f in _con_posicion(filas)]


# --- Géneros -----------------------------------------------------------------
# El género de una escucha es el de su álbum (ALBUM_GENERO). Cada escucha suma
# 1 a cada género del álbum (p. ej. un álbum "Pop" y "Dance" cuenta para ambos).
# Los álbumes sin géneros no suman a ninguno.


def top5_generos(conn: Connection, usuario_id: int, desde: datetime) -> list[TopGeneroOut]:
    """Top 5 de géneros (pantalla principal)."""
    filas = conn.execute(
        text("""
            SELECT g.genero_id, g.nombre,
                   COUNT(*)              AS reproducciones,
                   MAX(lj.fecha_escucha) AS ultima_escucha
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN album_genero AS ag  ON ag.album_id = ac.album_id
            INNER JOIN genero AS g         ON g.genero_id = ag.genero_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
            GROUP BY g.genero_id, g.nombre
            ORDER BY reproducciones DESC, ultima_escucha DESC, g.genero_id
            LIMIT 5
        """),
        {"usuario_id": usuario_id, "desde": _sin_zona(desde)},
    ).mappings().all()
    return [TopGeneroOut.model_validate(f) for f in _con_posicion(filas)]


def top20_generos(conn: Connection, usuario_id: int, desde: datetime) -> list[TopGeneroOut]:
    """Top 20 de géneros (pantalla /top/generos)."""
    filas = conn.execute(
        text("""
            SELECT g.genero_id, g.nombre,
                   COUNT(*)              AS reproducciones,
                   MAX(lj.fecha_escucha) AS ultima_escucha
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN album_genero AS ag  ON ag.album_id = ac.album_id
            INNER JOIN genero AS g         ON g.genero_id = ag.genero_id
            WHERE j.usuario_id = :usuario_id
              AND j.estado = 'FINALIZADO'
              AND lj.fecha_escucha >= :desde
            GROUP BY g.genero_id, g.nombre
            ORDER BY reproducciones DESC, ultima_escucha DESC, g.genero_id
            LIMIT 20
        """),
        {"usuario_id": usuario_id, "desde": _sin_zona(desde)},
    ).mappings().all()
    return [TopGeneroOut.model_validate(f) for f in _con_posicion(filas)]


# =============================================================================
# Métricas: resumen de lo escuchado (canciones, artistas, álbumes y géneros distintos)
# =============================================================================


def resumen_escuchas(conn: Connection, usuario_id: int, desde: datetime, dias: int, hasta: datetime) -> ResumenEscuchasOut:
    """Canciones, artistas, álbumes y géneros DISTINTOS escuchados por el usuario
    desde `desde` (últimos 30 días), en todos sus jams: activos y finalizados.

    - Una canción escuchada varias veces cuenta una sola vez.
    - Artistas: los de cada canción escuchada (CANCION_ARTISTA); un featuring
      suma a todos sus artistas.
    - Álbumes: el álbum con el que se registró cada escucha (ALBUM_CANCION).
    - Géneros: los del álbum de cada escucha (ALBUM_GENERO).
    """
    parametros = {"usuario_id": usuario_id, "desde": _sin_zona(desde)}
    # Tres consultas con el mismo filtro. COUNT(DISTINCT ...) cuenta cada
    # canción, álbum, artista o género una sola vez aunque se repita.
    canciones_y_albumes = conn.execute(
        text("""
            SELECT COUNT(DISTINCT ac.cancion_id) AS canciones,
                   COUNT(DISTINCT ac.album_id)   AS albumes
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            WHERE j.usuario_id = :usuario_id
              AND lj.fecha_escucha >= :desde
        """),
        parametros,
    ).mappings().one()
    artistas = conn.execute(
        text("""
            SELECT COUNT(DISTINCT ca.artista_id) AS artistas
            FROM lista_jam AS lj
            INNER JOIN jam AS j              ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac   ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN cancion_artista AS ca ON ca.cancion_id = ac.cancion_id
            WHERE j.usuario_id = :usuario_id
              AND lj.fecha_escucha >= :desde
        """),
        parametros,
    ).scalar()
    generos = conn.execute(
        text("""
            SELECT COUNT(DISTINCT ag.genero_id) AS generos
            FROM lista_jam AS lj
            INNER JOIN jam AS j            ON j.jam_id = lj.jam_id
            INNER JOIN album_cancion AS ac ON ac.album_cancion_id = lj.album_cancion_id
            INNER JOIN album_genero AS ag  ON ag.album_id = ac.album_id
            WHERE j.usuario_id = :usuario_id
              AND lj.fecha_escucha >= :desde
        """),
        parametros,
    ).scalar()
    return ResumenEscuchasOut(
        dias=dias, desde=desde, hasta=hasta, artistas=artistas, generos=generos, **canciones_y_albumes
    )
