import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const rehearsal = mode === 'rehearsal'
  const file = new URL('../.env', import.meta.url)
  const local = mode === 'development' && existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}
  const settings = rehearsal ? {} : process.env
  const publishableKey = settings.VITE_SUPABASE_PUBLISHABLE_KEY ?? local.SUPABASE_PUBLISHABLE_KEY
  if (publishableKey && !publishableKey.startsWith('sb_publishable_')) {
    throw new Error('Use a Supabase publishable key for the frontend.')
  }

  return {
    envDir: false,
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(settings.VITE_API_URL ?? local.VITE_API_URL ?? ''),
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(settings.VITE_SUPABASE_URL ?? local.SUPABASE_URL ?? ''),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(publishableKey ?? ''),
    },
    server: { watch: { ignored: ['**/.env*'] } },
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
  }
})
