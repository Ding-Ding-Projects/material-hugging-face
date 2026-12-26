// The repositories, people and papers opened lately, for Home, the New tab dialog and search.
export interface Recent { href: string; label: string; icon: string; type: string; at: number }
const KEY = 'material-hugging-face.recent.v1';
const LIMIT = 40;

function read(): Recent[] {
  try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter((r) => typeof r?.href === 'string' && r.href.startsWith('#/') && typeof r.label === 'string') : []; } catch { return []; }
}
export const recent = {
  list: read,
  add(r: Omit<Recent, 'at'>): void {
    const before = read();
    if (before[0]?.href === r.href) return;
    localStorage.setItem(KEY, JSON.stringify([{ ...r, at: Date.now() }, ...before.filter((x) => x.href !== r.href)].slice(0, LIMIT)));
  },
  clear(): void { localStorage.removeItem(KEY); },
};
