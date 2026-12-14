import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // L'API (back/) tourne sur le port 3001 : le front l'appelle via /api.
    // /git : dépôts des équipes de SAE (git clone http://localhost:5173/git/sae-1.git).
    proxy: { '/api': 'http://localhost:3001', '/git': 'http://localhost:3001' },
  },
});
