import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const BASE = '/parcelario/';

function localAssets(): Plugin {
  return {
    name: 'parcelario-assets',
    buildStart() {
      mkdirSync('public/tessdata', { recursive: true });
      mkdirSync('public/vendor/tesseract', { recursive: true });
      mkdirSync('public/vendor/pdfjs', { recursive: true });
      writeFileSync('public/tessdata/spa.traineddata', gunzipSync(readFileSync('vendor/spa.traineddata.gz')));
      writeFileSync('public/tessdata/eng.traineddata', gunzipSync(readFileSync('vendor/eng.traineddata.gz')));
      cpSync('node_modules/tesseract.js/dist/worker.min.js', 'public/vendor/tesseract/worker.min.js');
      for (const name of ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm']) {
        cpSync(`node_modules/tesseract.js-core/${name}`, `public/vendor/tesseract/${name}`);
      }
      // GitHub Pages does not serve .mjs as JavaScript. The worker bytes are unchanged; only the extension is .js.
      cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'public/vendor/pdfjs/pdf.worker.min.js');
      cpSync('node_modules/pdfjs-dist/cmaps', 'public/vendor/pdfjs/cmaps', { recursive: true });
      cpSync('node_modules/pdfjs-dist/standard_fonts', 'public/vendor/pdfjs/standard_fonts', { recursive: true });
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    localAssets(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      manifest: {
        name: 'Nan 1',
        short_name: 'Nan 1',
        description: 'Genera archivos KMZ de parcelas ejidales para Google Earth, en el teléfono y sin cuenta.',
        lang: 'es-MX',
        dir: 'ltr',
        id: BASE,
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#f3efe6',
        theme_color: '#1b3a2f',
        icons: [
          { src: `${BASE}apple-touch-icon.png`, sizes: '180x180', type: 'image/png', purpose: 'any' },
          { src: `${BASE}icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `${BASE}icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: `${BASE}icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        share_target: {
          action: `${BASE}compartido`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            files: [
              {
                name: 'archivos',
                accept: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/*'],
              },
            ],
          },
        },
      },
      injectManifest: {
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,mjs,woff,woff2}'],
        globIgnores: ['**/tessdata/**', '**/vendor/tesseract/**', 'sw.js', '**/sw.js', '**/index.html', '**/icons/**', '**/apple-touch-icon*.png'],
      },
    }),
  ],
});
