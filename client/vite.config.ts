import { fileURLToPath } from 'node:url'
import { defineConfig, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'

// The live cricket viewer reuses the mobile app's scoring engine and match helpers (pure
// TypeScript, no React Native), so the website shows exactly what the scorer's phone shows.
const cricket = fileURLToPath(new URL('../mobile/src/features/match-scoring', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@cricket': cricket } },
  server: { fs: { allow: [searchForWorkspaceRoot(process.cwd()), cricket] } },
})
