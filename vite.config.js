import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// viteSingleFile inlines everything, so dist/index.html opens with a double-click.
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  // During `npm run dev`, figures come from the Django server.
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
})
