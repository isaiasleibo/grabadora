import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import App from './App.jsx';
import { esNativo } from './lib/grabadora.js';
import './fonts.css';
import './styles.css';

function montar() {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
  // Ya lo escondió la intro; esto es por si no hubo (animaciones apagadas en el
  // teléfono), y ahí se va recién con la app dibujada.
  if (esNativo) {
    requestAnimationFrame(() => requestAnimationFrame(() => SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {})));
  }
}

if (esNativo) {
  StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
}

// La intro de index.html avisa cuando el logo ya está quieto.
(window.__introLista || Promise.resolve()).then(montar);
