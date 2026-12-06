import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3080',
      '/install-agent.sh': 'http://127.0.0.1:3080',
      '/agent': 'http://127.0.0.1:3080',
    },
  },
});
