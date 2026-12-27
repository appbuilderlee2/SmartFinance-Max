import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';
import { installBackendSync } from './utils/backendSync';
import './index.css';
import './smartfinance3.css';

// Before first render: adopt any fragment credentials handed over by the
// embedding Space (stripping them without touching the hash route) and
// pin safe-area insets when embedded in an iframe.
installBackendSync();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Register service worker for offline capabilities (PWA)
serviceWorkerRegistration.register();