import { join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { DEFAULT_SHARE_DIR, createShareMiddleware, resolveAdminCode } from './server/localShareServer.mjs'

/* Shared shelf photos: the same local API the standalone `npm run share`
   server exposes, mounted inside the dev and preview servers so
   `npm run dev -- --host` is enough to let phones on the network upload. */
const localSharedUploads = () => ({
  name: 'local-shared-uploads',
  configureServer(server) {
    server.middlewares.use(createShareMiddleware())
    resolveAdminCode(join(DEFAULT_SHARE_DIR, 'admin-code.txt'))
      .then((code) => server.config.logger.info(`  Shared uploads: open /upload from another device on this network. Owner delete code: ${code}`))
      .catch((error) => server.config.logger.warn(`  Shared uploads are unavailable: ${error.message}`))
  },
  configurePreviewServer(server) {
    server.middlewares.use(createShareMiddleware())
  },
})

export default defineConfig({
  plugins: [react(), localSharedUploads()],
})
