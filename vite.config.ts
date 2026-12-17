import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // Relative base: the same build runs at a domain root, under a sub-path
  // (GitHub Pages serves it from /PhantomNode/) and inside the Tauri desktop
  // shell. Runtime asset URLs therefore go through `import.meta.env.BASE_URL`,
  // never a leading slash.
  base: './',
  plugins: [react()],
})
