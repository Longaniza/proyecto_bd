"""Métricas del usuario.

- /metricas/resumen: cuántas canciones, artistas, álbumes y géneros distintos
  ha escuchado en los últimos 30 días, en todos sus jams (incluido el activo).
- /metricas/top (RF-MET-001): top de artistas, canciones, álbumes y géneros más escuchados.

El top se calcula con las canciones registradas en los jams FINALIZADOS del
usuario durante los últimos 30 días. Las escuchas de un jam activo empiezan a contar
cuando se finaliza.
"""

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends

from .. import crud
from sqlalchemy import Engine

from ..db import get_engine
from ..deps import get_usuario_actual
from ..models import ResumenEscuchasOut, TopListaOut, TopResumenOut, Usuario

router = APIRouter(prefix="/metricas", tags=["métricas"])

DIAS = 30

# Top 20 de cada tipo: cada uno es una consulta distinta (ver crud.top20_*).
_TOPS_20 = {
    "canciones": crud.top20_canciones,
    "artistas": crud.top20_artistas,
    "albumes": crud.top20_albumes,
    "generos": crud.top20_generos,
}


def _periodo() -> tuple[datetime, datetime]:
    # En SQL el filtro es  lj.fecha_escucha >= :desde  (en UTC; equivale a
    # NOW() - INTERVAL 30 DAY, pero así desde/hasta de la respuesta coinciden).
    hasta = datetime.now(timezone.utc)
    return hasta - timedelta(days=DIAS), hasta


@router.get("/resumen", response_model=ResumenEscuchasOut)
def resumen_escuchas(
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> ResumenEscuchasOut:
    """Canciones, artistas, álbumes y géneros distintos escuchados en los últimos 30 días."""
    desde, hasta = _periodo()
    with engine.connect() as conn:
        return crud.resumen_escuchas(conn, usuario.usuario_id, desde, DIAS, hasta)


@router.get("/top", response_model=TopResumenOut)
def top_resumen(
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> TopResumenOut:
    """Top 5 de canciones, artistas, álbumes y géneros en una sola respuesta (pantalla principal)."""
    desde, hasta = _periodo()
    # Cuatro consultas con la misma conexión (LIMIT 5 cada una).
    with engine.connect() as conn:
        return TopResumenOut(
            dias=DIAS,
            desde=desde,
            hasta=hasta,
            canciones=crud.top5_canciones(conn, usuario.usuario_id, desde),
            artistas=crud.top5_artistas(conn, usuario.usuario_id, desde),
            albumes=crud.top5_albumes(conn, usuario.usuario_id, desde),
            generos=crud.top5_generos(conn, usuario.usuario_id, desde),
        )


@router.get("/top/{tipo}", response_model=TopListaOut)
def top_detalle(
    tipo: Literal["canciones", "artistas", "albumes", "generos"],
    usuario: Usuario = Depends(get_usuario_actual),
    engine: Engine = Depends(get_engine),
) -> TopListaOut:
    """Top 20 de canciones, artistas, álbumes o géneros (pantalla /top/<tipo>)."""
    desde, hasta = _periodo()
    with engine.connect() as conn:
        items = _TOPS_20[tipo](conn, usuario.usuario_id, desde)
    return TopListaOut(dias=DIAS, desde=desde, hasta=hasta, tipo=tipo, items=items)
