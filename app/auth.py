"""Autenticación de la API usando el access token de Spotify.

El frontend hace el login con Spotify (PKCE) y envía su access token en
`Authorization: Bearer <token>`. Aquí lo validamos preguntándole a Spotify
quién es el usuario (GET /v1/me).
"""

import hashlib
import time

import httpx
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from .config import SPOTIFY_API_URL, TOKEN_CACHE_SECONDS


class SpotifyImage(BaseModel):
    url: str
    width: int | None = None
    height: int | None = None


class SpotifyUser(BaseModel):
    id: str
    display_name: str | None = None
    email: str | None = None
    country: str | None = None
    product: str | None = None
    images: list[SpotifyImage] | None = None


bearer_scheme = HTTPBearer(auto_error=False)

# hash(token) -> (expira_en, usuario). En memoria: suficiente para un proceso.
_token_cache: dict[str, tuple[float, SpotifyUser]] = {}


def _cache_get(key: str) -> SpotifyUser | None:
    entry = _token_cache.get(key)
    if entry and entry[0] > time.monotonic():
        return entry[1]
    _token_cache.pop(key, None)
    return None


def _cache_set(key: str, user: SpotifyUser) -> None:
    now = time.monotonic()
    for k in [k for k, (exp, _) in _token_cache.items() if exp <= now]:
        del _token_cache[k]
    _token_cache[key] = (now + TOKEN_CACHE_SECONDS, user)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> SpotifyUser:
    """Dependencia: exige un access token de Spotify válido."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Falta el token de acceso")

    token = credentials.credentials
    cache_key = hashlib.sha256(token.encode()).hexdigest()
    if cached := _cache_get(cache_key):
        return cached

    client: httpx.AsyncClient = request.app.state.http
    try:
        response = await client.get(
            f"{SPOTIFY_API_URL}/me", headers={"Authorization": f"Bearer {token}"}
        )
    except httpx.HTTPError:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "No se pudo contactar a Spotify")

    if response.status_code == 401:
        raise _unauthorized("Token inválido o expirado")
    if response.status_code == 403:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Spotify rechazó la cuenta")
    if response.status_code == 429:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Spotify está limitando las peticiones",
            headers={"Retry-After": response.headers.get("Retry-After", "5")},
        )
    if response.is_error:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Error al validar el token con Spotify")

    user = SpotifyUser.model_validate(response.json())
    _cache_set(cache_key, user)
    return user
