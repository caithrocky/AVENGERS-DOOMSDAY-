import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register Workbox offline Service Worker only in web browsers (native Capacitor Android bundles all assets locally)
const isNativeCapacitor = Boolean(
  (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
);
if (import.meta.env.PROD && !isNativeCapacitor && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
} else if (!import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations?.().then((regs) => {
    regs.forEach((r) => void r.unregister());
  });
}

createRoot(document.getElementById('root')!).render(<App />);
