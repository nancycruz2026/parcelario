/// <reference lib="webworker" />

import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { putInboxFile } from './lib/idb';
import { publicPath } from './lib/publicUrl';
import { SHELL_CACHE, directDocument, isIconPath, shouldHandleNavigation } from './lib/shellDocument';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

const OCR_CACHE = 'ocr-assets-v4';

let broadcastUpdate = false;

function shellUrl(): string {
  return new URL(publicPath('index.html'), self.location.origin).href;
}

function offlineDocument(): Response {
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nan 1</title><p>Nan 1 todavía no está guardada en el teléfono. Ábrela en Safari con internet y vuelve a abrir el ícono.</p>',
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

async function fetchDocument(event: FetchEvent, request: Request): Promise<Response> {
  try {
    if (request.mode === 'navigate' && event.preloadResponse) {
      const preload = await event.preloadResponse;
      if (preload) return preload;
    }
  } catch (error) {
    console.error(error);
  }
  const init: RequestInit = {
    credentials: 'same-origin',
    redirect: 'follow',
    cache: 'no-store',
  };
  try {
    return await fetch(request.url, { ...init, headers: request.headers });
  } catch (error) {
    console.error(error);
    return fetch(request.url, init);
  }
}

async function readShell(): Promise<Response | null> {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(shellUrl());
  if (!cached) return null;
  return directDocument(cached);
}

async function rememberShell(response: Response): Promise<void> {
  const cache = await caches.open(SHELL_CACHE);
  await cache.put(shellUrl(), response);
}

async function networkFirstShell(event: FetchEvent): Promise<Response> {
  try {
    const network = await fetchDocument(event, event.request);
    const direct = await directDocument(network);
    if (direct) {
      if (event.request.method === 'GET') {
        try {
          await rememberShell(direct.clone());
        } catch (error) {
          console.error(error);
        }
      }
      return direct;
    }
  } catch (error) {
    console.error(error);
  }
  try {
    const cached = await readShell();
    if (cached) return cached;
  } catch (error) {
    console.error(error);
  }
  return offlineDocument();
}

async function refreshShell(): Promise<void> {
  const network = await fetch(shellUrl(), { credentials: 'same-origin', redirect: 'follow', cache: 'reload' });
  const direct = await directDocument(network);
  if (direct) await rememberShell(direct);
}

// Registered before Workbox so a document load never falls through to a precached
// index.html (that response URL is not the page URL, and iOS standalone rejects it).
self.addEventListener('fetch', (event) => {
  let url: URL;
  try {
    url = new URL(event.request.url);
  } catch (error) {
    console.error(error);
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (isIconPath(url.pathname)) {
    event.stopImmediatePropagation();
    return;
  }

  if (event.request.method === 'POST' && url.pathname === publicPath('compartido')) {
    event.stopImmediatePropagation();
    event.respondWith(receiveShare(event.request));
    return;
  }

  if (shouldHandleNavigation(event.request, url, publicPath(''))) {
    event.stopImmediatePropagation();
    event.respondWith(networkFirstShell(event));
  }
});

// index.html and icons are not precached: navigations and the touch icon are handled above.
// directoryIndex/cleanURLs stay off so a miss cannot be answered with another URL.
precacheAndRoute(self.__WB_MANIFEST, { directoryIndex: null, cleanURLs: false });
cleanupOutdatedCaches();

registerRoute(
  ({ url }) => url.pathname.startsWith(publicPath('tessdata/')) || url.pathname.startsWith(publicPath('vendor/')),
  new NetworkFirst({
    cacheName: OCR_CACHE,
    networkTimeoutSeconds: 4,
    plugins: [new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
);

self.addEventListener('install', (event) => {
  broadcastUpdate = Boolean(self.registration.active);
  self.skipWaiting();
  event.waitUntil(refreshShell().catch((error) => console.error(error)));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key === 'ocr-local' ||
              (key.startsWith('ocr-assets-v') && key !== OCR_CACHE) ||
              (key.startsWith('app-shell-v') && key !== SHELL_CACHE),
          )
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
      if (!broadcastUpdate) return;
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) client.postMessage({ type: 'SW_UPDATED' });
    })(),
  );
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
  const location = new URL(`${publicPath('')}?compartido=1`, self.location.origin).href;
  return Response.redirect(location, 303);
}
