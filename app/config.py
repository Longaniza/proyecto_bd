import os
from pathlib import Path

from dotenv import load_dotenv

# Variables de .env en la raíz del proyecto (las del entorno tienen prioridad).
load_dotenv(Path(__file__).resolve().parent.parent / ".env")

# Orígenes que pueden llamar a la API desde el navegador (separados por comas).
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://127.0.0.1:5173").split(",")
    if origin.strip()
]

SPOTIFY_API_URL = "https://api.spotify.com/v1"

# Cuánto tiempo recordamos un token ya validado, para no llamar a Spotify en
# cada petición.
TOKEN_CACHE_SECONDS = int(os.getenv("TOKEN_CACHE_SECONDS", "300"))

# Base de datos MySQL 8. La URL lleva la contraseña: va en .env (no en el código).
#   mysql+pymysql://usuario:clave@127.0.0.1:3307/proyecto_bd?charset=utf8mb4
DATABASE_URL = os.getenv("DATABASE_URL", "")
if not DATABASE_URL:
    raise RuntimeError("Falta DATABASE_URL: copia .env.example como .env (ver README.md)")
