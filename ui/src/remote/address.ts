/** The address somebody pasted, the same way the desktop side reads it. */
export function readAddress(text: string): string | undefined {
  const t = text.trim(); if (!t || (/^[a-z][a-z\d+.-]*:(?!\d)/i.test(t) && !/^https?:\/\//i.test(t))) return undefined;
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`), here = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname); return u.username || u.password || (u.protocol === 'http:' && !here) ? undefined : u.origin; } catch { return undefined; }
}
