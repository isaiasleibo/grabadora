import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Un solo index.html autocontenido: el WebView lo carga como archivo local.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  build: { outDir: 'dist', assetsInlineLimit: 100000000, cssCodeSplit: false, target: 'es2020' },
  server: {
    port: 3000,
    // Sólo esta compu. Para verla desde el teléfono: npm run dev -- --host, y cortarlo al terminar.
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/*.{keystore,jks}', '**/keystore.properties', '**/CLAUDE.local.md'] },
  },
});
