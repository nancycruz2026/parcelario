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

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  const offerRefresh = () => publishUpdate(() => window.location.reload());
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) offerRefresh();
  });
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'SW_UPDATED') offerRefresh();
  });
  const scope = import.meta.env.BASE_URL;
  void navigator.serviceWorker
    .register(`${scope}sw.js`, { scope, updateViaCache: 'none' })
    .then((registration) => {
      const look = () => {
        void registration.update().catch((error) => console.error(error));
      };
      look();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') look();
      });
    })
    .catch((error) => console.error(error));
}

const root = document.getElementById('root');
if (!root) throw new Error('No está el contenedor de la aplicación.');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
