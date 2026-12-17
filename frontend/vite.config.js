import { fileURLToPath } from 'node:url'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, loadEnv } from 'vite'

// Корень проекта frontend (рядом с этим конфигом) — оттуда Vite читает .env-файлы.
const projectRoot = fileURLToPath(new URL('.', import.meta.url))

// Базовый путь сборки: всегда начинается и заканчивается на "/".
function normalizeBase(value) {
  if (!value) return '/'
  const withLeadingSlash = value.startsWith('/') ? value : `/${value}`
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, projectRoot, '')
  return {
    base: normalizeBase(env.VITE_BASE_PATH),
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] })
    ]
  }
})
