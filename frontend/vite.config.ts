import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { createLogger, defineConfig } from 'vite'
import type { ProxyOptions } from 'vite'

const handledDisconnects = new WeakSet<object>()
const logger = createLogger()
const logError = logger.error
logger.error = (message, options) => {
  if (options?.error && handledDisconnects.has(options.error)) return
  logError(message, options)
}

function serviceProxy(prefix: string, port: number, service: string): ProxyOptions {
  return {
    target: 'http://127.0.0.1:' + port,
    rewrite: (path) => path.slice(prefix.length) || '/',
    configure(proxy) {
      proxy.on('error', (error, _request, response) => {
        const code = (error as NodeJS.ErrnoException).code
        if (code !== 'ECONNREFUSED' && code !== 'ECONNRESET' && code !== 'ETIMEDOUT') return
        if (!('writeHead' in response) || response.headersSent || response.writableEnded || response.destroyed) return

        handledDisconnects.add(error)
        response.writeHead(503, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'Retry-After': '1',
        }).end(JSON.stringify({ detail: service + ' service is temporarily unavailable.' }))
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  customLogger: logger,
  plugins: [
    react(),
    babel({ include: /\/src\/.*\.[jt]sx?(?:$|\?)/, presets: [reactCompilerPreset()] }),
  ],
  server: {
    proxy: {
      '/api/question': serviceProxy('/api/question', 9700, 'Question'),
      '/api/tutor': serviceProxy('/api/tutor', 9710, 'Tutor'),
      '/api/simulator': serviceProxy('/api/simulator', 9720, 'Simulator'),
    },
  },
})
