/**
 * Serves dist the way GitHub Pages does (a slashless path 301s, and the directory
 * URL 302s to index.html) and checks the service worker in WebKit:
 * document loads are 200 with redirected=false, offline falls back to that document,
 * the Apple icon is a real 180 PNG, and the share POST does not reject.
 */
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { devices, webkit } from 'playwright';

const dist = join(fileURLToPath(new URL('..', import.meta.url)), 'dist');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
};

function listen(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function safeFile(pathname) {
  const rel = pathname.slice('/parcelario/'.length);
  const file = join(dist, rel);
  if (file !== dist && !file.startsWith(dist + sep)) return null;
  try {
    if (!statSync(file).isFile()) return null;
  } catch {
    return null;
  }
  return file;
}

const app = await listen((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/parcelario') {
    res.writeHead(301, { Location: '/parcelario/' });
    res.end();
    return;
  }
  if (url.pathname === '/parcelario/') {
    res.writeHead(302, { Location: `/parcelario/index.html${url.search}` });
    res.end();
    return;
  }
  if (!url.pathname.startsWith('/parcelario/')) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('missing');
    return;
  }
  const file = safeFile(url.pathname);
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('missing');
    return;
  }
  const body = readFileSync(file);
  res.writeHead(200, {
    'Content-Type': mime[extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'Content-Length': body.length,
  });
  res.end(body);
});

const other = await listen((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
  res.end('cross-ok');
});

const origin = `http://127.0.0.1:${app.address().port}`;
const crossOrigin = `http://127.0.0.1:${other.address().port}/ping`;
const report = {};

const browser = await webkit.launch();
try {
  const context = await browser.newContext({ ...devices['iPhone 14'], serviceWorkers: 'allow' });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));

  const first = await page.goto(`${origin}/parcelario/index.html`, { waitUntil: 'networkidle' });
  report.firstStatus = first.status();
  report.standalone = await page.evaluate(() => navigator.standalone === true);
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  await page.evaluate(() => navigator.serviceWorker.ready);

  const launch = await page.goto(`${origin}/parcelario/`, { waitUntil: 'domcontentloaded' });
  report.launch = {
    status: launch.status(),
    redirected: launch.request().redirectedFrom() !== null,
    url: launch.url(),
  };
  await page.locator('h1').waitFor({ state: 'visible' });
  report.heading = await page.locator('h1').innerText();

  report.shell = await page.evaluate(async () => {
    const res = await fetch('/parcelario/', { headers: { Accept: 'text/html' }, cache: 'no-store' });
    const text = await res.text();
    return {
      status: res.status,
      redirected: res.redirected,
      type: res.headers.get('content-type'),
      nan: text.includes('Nan 1'),
    };
  });

  report.icon = await page.evaluate(async () => {
    const res = await fetch('/parcelario/apple-touch-icon.png', { cache: 'no-store' });
    const bytes = new Uint8Array(await res.arrayBuffer());
    const view = new DataView(bytes.buffer);
    return {
      status: res.status,
      redirected: res.redirected,
      type: res.headers.get('content-type'),
      png: bytes[0] === 0x89 && bytes[1] === 0x50,
      width: view.getUint32(16),
      height: view.getUint32(20),
      colorType: bytes[25],
    };
  });

  report.share = await page.evaluate(async () => {
    const body = new FormData();
    body.append('archivos', new File(['hola'], 'nota.txt', { type: 'text/plain' }));
    const res = await fetch('/parcelario/compartido', { method: 'POST', body, redirect: 'manual' });
    return {
      status: res.status,
      type: res.type,
      redirected: res.redirected,
      location: res.headers.get('location'),
    };
  });

  report.cross = await page.evaluate(async (url) => {
    const res = await fetch(url);
    return { status: res.status, text: await res.text(), redirected: res.redirected };
  }, crossOrigin);

  await new Promise((resolve) => app.close(resolve));
  report.offlineFetch = await page.evaluate(async () => {
    const res = await fetch('/parcelario/', { headers: { Accept: 'text/html' }, cache: 'no-store' });
    const text = await res.text();
    return { status: res.status, redirected: res.redirected, app: text.includes('/assets/index-') };
  });
  const offline = await page.goto(`${origin}/parcelario/`, { waitUntil: 'domcontentloaded' });
  report.offline = { status: offline?.status() ?? null, heading: await page.locator('h1').innerText() };
  report.errors = errors;
  await browser.close();
} catch (error) {
  report.failed = String(error?.stack || error);
  await browser.close();
}

await new Promise((resolve) => app.close(() => resolve()));
await new Promise((resolve) => other.close(() => resolve()));
console.log(JSON.stringify(report, null, 2));
if (report.failed) process.exit(1);
const problems = [];
if (report.heading !== 'Nan 1') problems.push('heading');
if (report.launch?.status !== 200) problems.push('launch status');
if (report.shell?.status !== 200 || report.shell?.redirected !== false || report.shell?.nan !== true) problems.push('shell');
if (report.icon?.status !== 200 || report.icon?.width !== 180 || report.icon?.height !== 180 || report.icon?.png !== true || report.icon?.redirected !== false) problems.push('icon');
if (report.icon?.colorType !== 2) problems.push('icon alpha');
if (!(report.share?.status === 303 || report.share?.type === 'opaqueredirect')) problems.push('share');
if (report.cross?.text !== 'cross-ok') problems.push('cross-origin');
if (report.offline?.heading !== 'Nan 1') problems.push('offline');
if (problems.length) {
  console.error('FAILED', problems.join(', '));
  process.exit(1);
}
