import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Tailwind v4 diproses oleh plugin resminya agar aturan @theme/@tailwind
// tidak terbawa mentah ke CSS hasil build (dan tidak memicu warning minifier).
export default defineConfig({
  plugins: [react(), tailwindcss()],
})
