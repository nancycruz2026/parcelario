/** Cache for the HTML shell. Bump it when the navigation strategy changes. */
export const SHELL_CACHE = 'app-shell-v7';

export interface FetchLike {
  method: string;
  mode: string;
  destination: string;
  headers: { get(name: string): string | null };
}

/** Home-screen icons must come from the network as a normal PNG, not from the precache. */
export function isIconPath(pathname: string): boolean {
  return (
    /\/apple-touch-icon(?:-\d+x\d+)?(?:-precomposed)?\.png$/i.test(pathname) ||
    /\/icons\/[^/]+\.png$/i.test(pathname) ||
    pathname.endsWith('/favicon.ico')
  );
}

export function isStaticAssetPath(pathname: string): boolean {
  return (
    isIconPath(pathname) ||
    pathname.includes('/assets/') ||
    pathname.includes('/vendor/') ||
    pathname.includes('/tessdata/') ||
    /\/sw\.js$/i.test(pathname) ||
    pathname.endsWith('/manifest.webmanifest') ||
    /\.(?:js|mjs|css|wasm|png|svg|ico|woff2?|map|json)$/i.test(pathname)
  );
}

export function isShellPath(pathname: string, base: string): boolean {
  const normalized = base.endsWith('/') ? base : `${base}/`;
  const bare = normalized.slice(0, -1);
  return pathname === normalized || pathname === bare || pathname === `${normalized}index.html`;
}

/**
 * Document loads, including the odd standalone request whose mode is not
 * `navigate` but whose path is the app shell.
 */
export function shouldHandleNavigation(request: FetchLike, url: URL, base: string): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (isStaticAssetPath(url.pathname)) return false;
  if (request.mode === 'navigate' || request.destination === 'document' || request.destination === 'iframe') return true;
  if (!isShellPath(url.pathname, base)) return false;
  const accept = request.headers.get('accept') || '';
  return accept.includes('text/html');
}

/**
 * A response iOS will keep for a home-screen launch.
 * `redirected: true`, a 3xx, or an opaque redirect all become "el servidor no responde"
 * in standalone mode. A freshly constructed 200 has `redirected === false` and an empty URL,
 * so it is not the precache entry for `index.html`.
 */
export async function directDocument(response: Response): Promise<Response | null> {
  if (response.type === 'opaqueredirect' || response.type === 'opaque' || response.type === 'error') return null;
  if (response.status !== 200) return null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType && !contentType.includes('text/html')) return null;
  const headers = new Headers(response.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  headers.delete('location');
  if (!headers.get('content-type')) headers.set('content-type', 'text/html; charset=utf-8');
  const body = await response.blob();
  return new Response(body, { status: 200, statusText: 'OK', headers });
}
