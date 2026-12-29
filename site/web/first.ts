// The first visit: the choices made on the start page come along, with only a little glass, one tab open and no
// window in the way. The setup and the tour wait on the first page.
import { PAGES } from './pages';
const KEY = 'material-hugging-face.settings.v1', get = (k: string) => { try { return localStorage.getItem(`mhf.${k}`); } catch { return null; } };
try {
  if (!localStorage.getItem(KEY)) {
    const from = document.referrer, theme = get('theme');
    localStorage.setItem(KEY, JSON.stringify({ onboarded: true, openTabs: ['home'], everOffered: PAGES.map((p) => p.id), glass: 'light', look: get('look') === 'plain' ? 'plain' : 'modern', theme: theme === 'dark' || theme === 'light' ? theme : 'system', language: from.endsWith('/yue/') || (!from && /^(yue|zh-(HK|MO|Hant-HK))/i.test(navigator.language)) ? 'yue' : 'en' }));
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('./offline.js').catch(() => {});
} catch { /* storage is blocked: everything works until the page closes */ }
