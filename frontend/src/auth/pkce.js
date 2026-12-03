// Utilidades para el flujo Authorization Code con PKCE (RFC 7636).

function base64UrlEncode(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Cadena aleatoria segura, apta como code_verifier o state. */
export function generateRandomString(byteLength = 64) {
  return base64UrlEncode(crypto.getRandomValues(new Uint8Array(byteLength)))
}

/** code_challenge = BASE64URL(SHA256(code_verifier)) */
export async function generateCodeChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64UrlEncode(new Uint8Array(digest))
}
