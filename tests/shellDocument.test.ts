import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { directDocument, isIconPath, shouldHandleNavigation } from '../src/lib/shellDocument';

const base = '/parcelario/';

function request(init: { method?: string; mode?: string; destination?: string; accept?: string }) {
  return {
    method: init.method ?? 'GET',
    mode: init.mode ?? '',
    destination: init.destination ?? '',
    headers: { get: (name: string) => (name.toLowerCase() === 'accept' ? init.accept ?? null : null) },
  };
}

describe('navegación del service worker', () => {
  it('atiende el arranque de la app y no los archivos estáticos', () => {
    expect(shouldHandleNavigation(request({ mode: 'navigate' }), new URL('http://localhost/parcelario/'), base)).toBe(true);
    expect(shouldHandleNavigation(request({ mode: 'navigate' }), new URL('http://localhost/parcelario'), base)).toBe(true);
    expect(
      shouldHandleNavigation(request({ destination: 'document' }), new URL('http://localhost/parcelario/index.html'), base),
    ).toBe(true);
    expect(
      shouldHandleNavigation(request({ accept: 'text/html' }), new URL('http://localhost/parcelario/?compartido=1'), base),
    ).toBe(true);
    expect(
      shouldHandleNavigation(request({ mode: 'navigate' }), new URL('http://localhost/parcelario/assets/index.js'), base),
    ).toBe(false);
    expect(
      shouldHandleNavigation(request({ mode: 'navigate' }), new URL('http://localhost/parcelario/apple-touch-icon.png'), base),
    ).toBe(false);
  });

  it('reconoce el ícono de iOS', () => {
    expect(isIconPath('/parcelario/apple-touch-icon.png')).toBe(true);
    expect(isIconPath('/parcelario/apple-touch-icon-180x180-precomposed.png')).toBe(true);
    expect(isIconPath('/parcelario/icons/apple-touch-icon.png')).toBe(true);
    expect(isIconPath('/parcelario/assets/index.js')).toBe(false);
  });

  it('no sirve una redirección: copia el documento final a una respuesta 200', async () => {
    const server = await listen((req, res) => {
      if (req.url === '/start') {
        res.writeHead(302, { Location: '/index.html' });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<title>Nan 1</title>');
    });
    try {
      const port = (server.address() as AddressInfo).port;
      const redirected = await fetch(`http://127.0.0.1:${port}/start`);
      expect(redirected.redirected).toBe(true);
      expect(redirected.status).toBe(200);
      const direct = await directDocument(redirected);
      expect(direct).not.toBeNull();
      expect(direct!.redirected).toBe(false);
      expect(direct!.status).toBe(200);
      expect(direct!.url).toBe('');
      expect(direct).not.toBe(redirected);
      expect(await direct!.text()).toContain('Nan 1');

      const bounce = await fetch(`http://127.0.0.1:${port}/start`, { redirect: 'manual' });
      expect(await directDocument(bounce)).toBeNull();
    } finally {
      await close(server);
    }
  });
});

function listen(handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<Server> {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
}
