import '@fontsource/source-sans-3/latin-400.css';
import '@fontsource/source-sans-3/latin-ext-400.css';
import '@fontsource/source-sans-3/latin-600.css';
import '@fontsource/source-sans-3/latin-ext-600.css';
import '@fontsource/source-serif-4/latin-600.css';
import '@fontsource/source-serif-4/latin-ext-600.css';
import 'leaflet/dist/leaflet.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { publishUpdate } from './lib/updates';
import './styles.css';

if (import.meta.env.PROD) {
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      onNeedRefresh() {
        publishUpdate(() => {
          void update(true);
        });
      },
      onRegisteredSW(_url, registration) {
        if (!registration) return;
        const look = () => {
          void registration.update();
        };
        look();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') look();
        });
      },
    });
  });
}

const root = document.getElementById('root');
if (!root) throw new Error('No está el contenedor de la aplicación.');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
