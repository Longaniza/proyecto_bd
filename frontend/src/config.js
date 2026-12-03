export const SPOTIFY_CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID?.trim() ?? ''

export const SPOTIFY_REDIRECT_URI =
  import.meta.env.VITE_SPOTIFY_REDIRECT_URI?.trim() || `${window.location.origin}/callback`

// Permisos que se le piden al usuario. Ajusta según lo que necesites:
// https://developer.spotify.com/documentation/web-api/concepts/scopes
export const SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-email',
  'user-read-playback-state',
]

export const isSpotifyConfigured = Boolean(SPOTIFY_CLIENT_ID)

export const API_URL = (import.meta.env.VITE_API_URL?.trim() || 'http://127.0.0.1:8000').replace(/\/$/, '')
