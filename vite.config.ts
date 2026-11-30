import { createReadStream, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { coachMock } from './tests/fixtures/coach-mock';

const base = '/infinite/';
const require = createRequire(import.meta.url);
const pdfPackage = dirname(require.resolve('pdfjs-dist/package.json'));
const pdfAssets = new Map<string, string>([
  ['pdf/LICENSE', join(pdfPackage, 'LICENSE')],
]);
for (const folder of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
  for (const filename of readdirSync(join(pdfPackage, folder))) {
    // Only PDF image and color decoders are shipped. The PDF scripting engine is omitted.
    if (folder === 'wasm' && filename.startsWith('quickjs-')) continue;
    if (/^[\w.-]+$/.test(filename))
      pdfAssets.set(
        'pdf/' + folder + '/' + filename,
        join(pdfPackage, folder, filename),
      );
  }
}

export default defineConfig(({ mode }) => ({
  base,
  plugins: [
    react(),
    ...(mode === 'coach-test' ? [coachMock()] : []),
    {
      name: 'infinite-pdf-assets',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const path = request.url?.split('?')[0];
          const file = path?.startsWith(base)
            ? pdfAssets.get(path.slice(base.length))
            : undefined;
          if (!file) return next();
          response.setHeader(
            'Content-Type',
            file.endsWith('.wasm')
              ? 'application/wasm'
              : file.endsWith('.js')
                ? 'text/javascript'
                : 'application/octet-stream',
          );
          createReadStream(file).pipe(response);
        });
      },
      generateBundle() {
        for (const [fileName, path] of pdfAssets) {
          this.emitFile({
            type: 'asset',
            fileName,
            source: readFileSync(path),
          });
        }
      },
    },
    {
      name: 'infinite-static-policy',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler: () => [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content:
                "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
            },
            injectTo: 'head-prepend',
          },
        ],
      },
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: base,
        name: 'Infinite',
        short_name: 'Infinite',
        description: 'A personal workspace for learning and growth.',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#F8F5EE',
        theme_color: '#F8F5EE',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        cacheId: 'infinite',
        clientsClaim: true,
        navigateFallback: base + 'index.html',
        navigateFallbackAllowlist: [/^\/infinite\/(?:index\.html)?$/],
        globPatterns: [
          '**/*.{js,mjs,css,html,woff2,svg,png,webmanifest,bcmap,pfb,ttf,wasm,icc}',
        ],
      },
    }),
  ],
}));
