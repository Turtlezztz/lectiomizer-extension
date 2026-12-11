// The phone app's entry (iOS + Android, see capacitor.config.ts). Everything that
// imports Capacitor is reached from here only, never from the extension's entrypoints.
import { createRoot } from 'react-dom/client';
import '@/styles/app.css';

// Only vite.mobile.config.ts builds this file (it lives outside src/entrypoints, which WXT
// builds into the extension). The mode check is a second guard: in any other build the
// bundler drops this branch and what it imports, so no Capacitor code or phone UI gets out.
if (import.meta.env.MODE === 'mobile') {
  Promise.all([import('@/mobile'), import('@/app/MobileApp')]).then(([{ initMobile }, { MobileApp }]) =>
    // Transport, storage and the platform host are in place before the first render.
    initMobile().finally(() => createRoot(document.getElementById('root')!).render(<MobileApp />)),
  );
}
