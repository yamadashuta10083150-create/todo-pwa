import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'node:path'

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  plugins: [react()],
  test: { environment: 'jsdom', setupFiles: ['./src/__tests__/setup.js'], globals: true },
})
