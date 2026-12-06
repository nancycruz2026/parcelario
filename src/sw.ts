/// <reference lib="webworker" />

import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { putInboxFile } from './lib/idb';
import { publicPath } from './lib/publicUrl';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL(publicPath('index.html'))));

registerRoute(
  ({ url }) =>
    url.pathname.startsWith(publicPath('tessdata/')) || url.pathname.startsWith(publicPath('vendor/tesseract/')),
  new CacheFirst({
    cacheName: 'ocr-local',
    plugins: [new ExpirationPlugin({ maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
);

self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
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
