import { createReadStream, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { appBasePath } from './app.config';
import { productName } from './src/shared/brand';
import { coachMock } from './tests/fixtures/coach-mock';

const require = createRequire(import.meta.url);
const escapedBase = appBasePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pdfPackage = dirname(require.resolve('pdfjs-dist/package.json'));
const pdfAssets = new Map<string, string>([
  ['pdf/LICENSE', join(pdfPackage, 'LICENSE')],
]);
for (const folder of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
  for (const filename of readdirSync(join(pdfPackage, folder))) {
    // Only PDF image and color decoders are shipped. The PDF scripting engine is omitted.
    if (folder === 'wasm' && /quickjs/i.test(filename)) continue;
    if (/^[\w.-]+$/.test(filename))
      pdfAssets.set(
        'pdf/' + folder + '/' + filename,
        join(pdfPackage, folder, filename),
      );
  }
}

const contentSecurityPolicy = [
  "default-src 'none'",
  // App and decoder modules are bundled locally. Only Wasm compilation is allowed.
  "script-src 'self' 'wasm-unsafe-eval'",
  "script-src-attr 'none'",
  // App styles and typefaces are bundled locally.
  "style-src 'self'",
  "font-src 'self'",
  // Bundled PDF support data and the same-origin test Coach endpoint. The
  // public build has no live provider; any future approved host must be explicit.
  "connect-src 'self'",
  // App icons are local files; PDF covers and thumbnails use local Blob URLs.
  "img-src 'self' blob:",
  // The PDF parsing worker and installable app assets are served by this app.
  "worker-src 'self'",
  "manifest-src 'self'",
  // The app needs no frames, plugins, base URL rewrites, or HTML form navigation.
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

export default defineConfig(({ mode }) => ({
  base: appBasePath,
  plugins: [
    react(),
    ...(mode === 'coach-test' ? [coachMock()] : []),
    {
      name: 'liminal-pdf-assets',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const path = request.url?.split('?')[0];
          const file = path?.startsWith(appBasePath)
            ? pdfAssets.get(path.slice(appBasePath.length))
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
      name: 'liminal-static-policy',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler: () => [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: contentSecurityPolicy,
            },
            injectTo: 'head-prepend',
          },
        ],
      },
    },
    {
      name: 'liminal-pages-fallback',
      apply: 'build',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          const entry = bundle['index.html'];
          if (!entry || entry.type !== 'asset')
            this.error('The Pages fallback requires the built index.html.');
          this.emitFile({
            type: 'asset',
            fileName: '404.html',
            source: entry.source,
          });
        },
      },
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: appBasePath,
        name: productName,
        short_name: productName,
        description: 'A personal workspace for learning and growth.',
        start_url: appBasePath,
        scope: appBasePath,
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
        cacheId: 'liminal',
        importScripts: ['prune-legacy-precache.js'],
        clientsClaim: true,
        navigateFallback: appBasePath + 'index.html',
        navigateFallbackAllowlist: [
          // Document navigations for clean route aliases also work while offline.
          new RegExp('^' + escapedBase + '(?:index\\.html|[^.?]*)(?:\\?.*)?$'),
        ],
        globPatterns: [
          '**/*.{js,mjs,css,html,woff2,svg,png,webmanifest,bcmap,pfb,ttf,wasm,icc}',
        ],
        globIgnores: ['**/node_modules/**/*', '404.html'],
      },
    }),
  ],
}));
