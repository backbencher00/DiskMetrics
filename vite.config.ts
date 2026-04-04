import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  define: {
    global: 'globalThis',   // 👈 added
  },
  assetsInclude: ['**/*.svg', '**/*.csv'],
    server: {
      port: 5173,
      strictPort: true, // 🔥 important
    }
})

