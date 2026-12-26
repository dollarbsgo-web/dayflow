import { createRoot } from 'react-dom/client';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/hind-siliguri/bengali-400.css';
import '@fontsource/hind-siliguri/bengali-500.css';
import '@fontsource/hind-siliguri/bengali-600.css';
import '@fontsource/hind-siliguri/bengali-700.css';
import './styles.css';
import { init } from './data/store';
import { initNav } from './ui/nav';
import { App } from './App';
import { inPreviewFrame, unlockAudio } from './lib/platform';

void init().then(() => {
  initNav();
  createRoot(document.getElementById('root')!).render(<App />);
});
addEventListener('pointerdown', unlockAudio, { once: true });
if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && 'serviceWorker' in navigator && !inPreviewFrame())
  addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Offline mode is unavailable', e)));
