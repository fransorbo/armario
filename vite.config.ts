import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };
import type { Plugin } from 'vite';
import { handleProxy } from './worker/src/proxy';

/** En desarrollo, el mismo intermediario de enlaces que el Worker, en /__proxy. */
function devLinkProxy(): Plugin {
  return {
    name: 'dev-link-proxy',
    configureServer(server) {
      server.middlewares.use('/__proxy', async (req, res) => {
        const origin = (req.headers.origin as string | undefined) ?? 'http://localhost:5173';
        const r = await handleProxy(`http://localhost${req.originalUrl}`, req.method ?? 'GET', origin);
        res.statusCode = r.status;
        for (const [k, v] of Object.entries(r.headers)) res.setHeader(k, v);
        res.end(typeof r.body === 'string' ? r.body : Buffer.from(r.body));
      });
    },
  };
}

// En GitHub Pages la app vive en /armario/; en local, en /
const base = process.env.GITHUB_PAGES ? '/armario/' : '/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    devLinkProxy(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Armario',
        short_name: 'Armario',
        description: 'Tu armario, outfits y registro de uso. Datos solo en tu iPhone.',
        lang: 'es',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f6f4f1',
        theme_color: '#f6f4f1',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,json}'],
        // Los .wasm y modelos se cachean aparte, al usarse por primera vez
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.hostname === 'staticimgly.com' || url.hostname.endsWith('huggingface.co') || url.hostname.endsWith('hf.co') || url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'modelos-ia', expiration: { maxEntries: 200 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers', 'onnxruntime-web'] },
  test: { environment: 'node', setupFiles: ['src/test-setup.ts'] },
});
