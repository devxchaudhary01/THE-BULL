import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Frontend calls /api/... and Vite forwards it to the Express backend.
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
})
