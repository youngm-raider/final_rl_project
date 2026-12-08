import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ include: /\/src\/.*\.[jt]sx?(?:$|\?)/, presets: [reactCompilerPreset()] }),
  ],
  server: {
    proxy: {
      '/api/question': {
        target: 'http://127.0.0.1:9700',
        rewrite: (path) => path.replace(/^\/api\/question/, ''),
      },
      '/api/tutor': {
        target: 'http://127.0.0.1:9710',
        rewrite: (path) => path.replace(/^\/api\/tutor/, ''),
      },
    },
  },
})
