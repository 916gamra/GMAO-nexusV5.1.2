import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA Service Worker with graceful fallback if served outside HTTP/HTTPS
if (typeof window !== 'undefined' && (window.location.protocol === 'https:' || window.location.protocol === 'http:')) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Graceful fallback when running in restricted preview or file://
      },
    });
  } catch {
    // Graceful fallback
  }
}

createRoot(document.getElementById('root')!).render(<App />);
