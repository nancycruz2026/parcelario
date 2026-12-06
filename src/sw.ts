/// <reference lib="webworker" />

import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { putInboxFile } from './lib/idb';
import { publicPath } from './lib/publicUrl';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

const OCR_CACHE = 'ocr-assets-v2';

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Never answer a script, worker, or asset request with index.html.
// Safari reports that as "Importing a module script failed."
registerRoute(
  new NavigationRoute(createHandlerBoundToURL(publicPath('index.html')), {
    denylist: [/\/assets\//, /\/vendor\//, /\/tessdata\//, /\/sw\.js$/, /\/manifest\.webmanifest$/, /\.(?:js|mjs|css|wasm|png|svg|ico|woff2?)$/i],
  }),
);

registerRoute(
  ({ url }) => url.pathname.startsWith(publicPath('tessdata/')) || url.pathname.startsWith(publicPath('vendor/')),
  new NetworkFirst({
    cacheName: OCR_CACHE,
    networkTimeoutSeconds: 4,
    plugins: [new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
);

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key === 'ocr-local' || (key.startsWith('ocr-assets-v') && key !== OCR_CACHE))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname === publicPath('compartido')) {
    event.respondWith(receiveShare(event.request));
  }
});

async function receiveShare(request: Request): Promise<Response> {
  try {
    const form = await request.formData();
    const files = [...form.getAll('archivos'), ...form.getAll('archivos[]')].filter(
      (value): value is File => value instanceof File && value.size > 0,
    );
    for (const file of files) await putInboxFile(file);
  } catch (error) {
    console.error(error);
  }
  return Response.redirect(new URL(`${publicPath('')}?compartido=1`, request.url), 303);
}
