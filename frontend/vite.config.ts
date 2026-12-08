import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Same-origin in dev so the httpOnly refresh cookie works without CORS gymnastics.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
