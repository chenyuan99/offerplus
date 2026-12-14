import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { OwlfferLoadingBoundary } from './components/OwlfferLoader';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <OwlfferLoadingBoundary>
      <App />
    </OwlfferLoadingBoundary>
  </React.StrictMode>
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('Service worker registration failed:', error);
    });
  });
}
