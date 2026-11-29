import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative base so the build works inside the Tauri window too.
  base: './',
  // Tauri dev loads http://localhost:5173 (src-tauri/tauri.conf.json); fail instead of moving ports.
  server: { port: 5173, strictPort: true },
  test: {
    globals: true,
    environment: 'node',
  },
});
