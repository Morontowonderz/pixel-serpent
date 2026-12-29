import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { configureOpenAIAds } from './platform/openaiAds';

if (typeof window !== 'undefined') {
  registerSW({ immediate: true });
}

configureOpenAIAds(import.meta.env.VITE_OPENAI_ADS_PIXEL_ID);
createRoot(document.getElementById('root')!).render(<App />);
