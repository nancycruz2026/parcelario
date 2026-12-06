/** Absolute URL for a file in `public/`, including the Vite base (`/parcelario/` on GitHub Pages). */
export function publicUrl(path: string): string {
  const relative = path.replace(/^\/+/, '');
  return new URL(`${import.meta.env.BASE_URL}${relative}`, self.location.origin).href;
}

/** Pathname for a `public/` file, including the base prefix. */
export function publicPath(path: string): string {
  const relative = path.replace(/^\/+/, '');
  return `${import.meta.env.BASE_URL}${relative}`;
}
