/// <reference types="vitest" />
import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import wails from '@wailsio/runtime/plugins/vite'

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [react(), wails('./bindings')],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/intervals.ts', './src/test/setup.ts'],
  },
})
