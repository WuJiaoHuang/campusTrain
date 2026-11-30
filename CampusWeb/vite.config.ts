import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = {
    '/api/campus': {
      target: env.CAMPUS_PROXY_TARGET || 'http://127.0.0.1:8080',
      rewrite: (path: string) => path.replace(/^\/api\/campus/, ''),
    },
    '/api/agent': {
      target: env.AGENT_PROXY_TARGET || 'http://127.0.0.1:8000',
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    },
  }
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy,
      watch: { ignored: ['**/*.md', '**/tests/**', '**/test-results/**', '**/screenshots/**'] },
    },
    preview: { proxy },
  }
})
