from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .auth import SpotifyUser, get_current_user
from .config import CORS_ORIGINS
from .routers import jams, metricas, sesion, usuarios


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Un único cliente HTTP reutilizable para hablar con Spotify.
    async with httpx.AsyncClient(timeout=10) as client:
        app.state.http = client
        yield


app = FastAPI(title="Proyecto BD", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(sesion.router)
app.include_router(usuarios.router)
app.include_router(jams.router)
app.include_router(metricas.router)


@app.get("/")
def root():
    return {"message": "Hola, FastAPI funcionando"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/me")
def me(user: SpotifyUser = Depends(get_current_user)) -> SpotifyUser:
    """Ruta protegida: devuelve el usuario dueño del token de Spotify."""
    return user
