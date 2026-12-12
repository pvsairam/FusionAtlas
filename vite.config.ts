import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    watch: {
      ignored: ['**/.cache/**', '**/public/data/**'],
    },
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          reactflow: ['@xyflow/react'],
          dagre: ['@dagrejs/dagre'],
        },
      },
    },
  },
})
