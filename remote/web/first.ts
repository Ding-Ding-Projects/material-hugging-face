// The first visit starts with Google's own look, the visitor's own clock and language, and no window in the way.
const KEY = 'material-hugging-face.settings.v1';
try { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ onboarded: true, openTabs: ['home'], glass: 'auto', timeZone: 'device', language: /^(yue|zh-(HK|MO|Hant-HK))/i.test(navigator.language) ? 'yue' : 'en' })); } catch { /* storage is blocked: the choices last until the page closes */ }
