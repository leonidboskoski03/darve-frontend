import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  if (mode === 'design') throw new Error('Use npm run dev:design for the local design preview.');
  return {
    cacheDir: `node_modules/.cache/vite-${mode}`,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'isolated-overlay-entry',
        configureServer(server) {
          server.middlewares.use((request, response, next) => {
            if (/^\/overlay\/[^/?]+(?:\?.*)?$/.test(request.url ?? '')) {
              request.url = '/overlay.html';
              response.setHeader('Cache-Control', 'no-store');
              response.setHeader('Referrer-Policy', 'no-referrer');
            }
            next();
          });
        },
        configurePreviewServer(server) {
          server.middlewares.use((request, response, next) => {
            if (/^\/overlay\/[^/?]+(?:\?.*)?$/.test(request.url ?? '')) {
              request.url = '/overlay.html';
              response.setHeader('Cache-Control', 'no-store');
              response.setHeader('Referrer-Policy', 'no-referrer');
            }
            next();
          });
        },
      },
    ],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    optimizeDeps: {
      entries: [
        'index.html',
        'template-preview.html',
        'tests/fixtures/primitives.html',
        'tests/fixtures/session.html',
        'tests/fixtures/realtime.html',
        'tests/fixtures/creator.html',
      ],
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      // Transform the shop preview frame up front so the first shop visit is not cold.
      warmup: { clientFiles: ['./src/app/template-preview-main.tsx'] },
      // Build and test output must not reach the dev watcher: a production or acceptance
      // build used to force a full reload of every open dev page.
      watch: {
        ignored: [
          '**/dist/**',
          '**/dist-staff/**',
          '**/dist-acceptance/**',
          '**/test-results/**',
          '**/playwright-report/**',
        ],
      },
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem}',
          '**/.git/**',
          '**/artifacts.local/**',
          '**/test-results/**',
          '**/playwright-report/**',
          '**/tools/**',
        ],
      },
    },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
    build: {
      sourcemap: false,
      rolldownOptions: {
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url)),
          overlay: fileURLToPath(new URL('./overlay.html', import.meta.url)),
          'template-preview': fileURLToPath(new URL('./template-preview.html', import.meta.url)),
          'checkout-return': fileURLToPath(new URL('./checkout-return.html', import.meta.url)),
        },
      },
    },
  };
});
