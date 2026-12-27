import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

const HOST = '127.0.0.1'
const PORT = 3200

export default defineConfig({
  resolve: { tsconfigPaths: true },
  server: { host: HOST, port: PORT, strictPort: true },
  plugins: [
    tanstackStart(),
    nitro({
      preset: 'node_server',
      plugins: ['./src/shared/access/nitro-access.server.ts'],
    }),
    react(),
  ],
})
