import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

// Vite builds the Mini App into dist/, which the worker serves as static assets
// (see "assets" in wrangler.jsonc). In dev, API calls go to `wrangler dev`.
export default defineConfig({
  plugins: [preact()],
  server: {
    proxy: { '/api': 'http://localhost:8787' },
  },
});
