import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Spotify ya no acepta "localhost" como redirect URI: hay que usar la IP de
// loopback explícita (http://127.0.0.1:PUERTO). Por eso fijamos host y puerto.
const server = { host: '127.0.0.1', port: 5173, strictPort: true }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server,
  preview: server,
})
