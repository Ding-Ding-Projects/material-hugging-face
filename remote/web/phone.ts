// The phone apps show this very page in a shell of their own. When one is around, the two agree on
// the look, and the phone gets the key it may listen for alerts with.
import { settings } from '@app/settings';
import { prefersDark } from '@app/theme';
import { api, S } from './net';
interface Phone { ready(json: string): void; open(what: string): void; look(json: string): void; key?(key: string): void }
export const phone = (): Phone | undefined => (globalThis as any).hfPhone;
let told = '', gave = '';
const look = (): void => { const s = settings.effective(), v = JSON.stringify({ dark: prefersDark(s), plain: s.look === 'plain', lang: s.language, colour: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || (prefersDark(s) ? '#202020' : '#f3f3f3') }); if (v !== told) { told = v; phone()?.look(v); } };
export async function giveKey(): Promise<void> { if (!phone()?.key || S.phase !== 'in' || gave === S.me.device) return; gave = S.me.device; const r = await api('alert-key'); if (r.ok) phone()!.key!(r.key); else gave = ''; }
export function startPhone(): void {
  if (!phone()) return; phone()!.ready('{"menu":true}'); look(); settings.subscribe(() => queueMicrotask(look));
  addEventListener('hf-phone', (e) => { const l = (e as CustomEvent).detail?.look; if (!l) return; settings.set({ ...(/^#[0-9a-f]{6}$/i.test(l.seed) ? { seedColor: l.seed } : {}), ...(typeof l.dark === 'boolean' ? { theme: l.dark ? 'dark' : 'light' } : {}), ...(typeof l.plain === 'boolean' ? { look: l.plain ? 'plain' : 'modern' } : {}), ...(['en', 'yue', 'both'].includes(l.lang) ? { language: l.lang } : {}) } as any); });
}
