// Takes secrets and personal names out of the text of a session before it leaves this computer. It finds what
// has a known shape or a telling name beside it; a person still looks through the result before it is sent.
export interface Cleaned { text: string; secrets: number; names: number }

const SHAPES: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bhf_[A-Za-z0-9]{20,}\b/g, /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, /\bgithub_pat_[A-Za-z0-9_]{40,}\b/g, /\bglpat-[\w-]{20,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g, /\bAKIA[0-9A-Z]{16}\b/g, /\bAIza[\w-]{35}\b/g, /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, /\bnpm_[A-Za-z0-9]{36}\b/g, /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g,
];
// A value that stands beside a name such as password or api_key, also inside quoted JSON.
const NAMED = /((?:password|passwd|secret|api[_-]?key|access[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key)[\w-]*\\*["']?\s*[:=]\s*\\*["']?)([^\s"'\\,;}{<>()[\]$]{6,})/gi;
const BEARER = /\b(Bearer|Basic)(\s+)([A-Za-z0-9._~+/=-]{16,})/g;
const IN_ADDRESS = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@"'\\]+:)([^\s@/"'\\]+)(@)/gi;
const MAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g;
const HOMES = /((?:[A-Za-z]:)?(?:\\+|\/)(?:Users|home)(?:\\+|\/))([^\\/\s"'<>|:]+)/g;
const KEPT = new Set(['runner', 'user', 'public', 'shared', 'default', 'root', 'someone']);

export function clean(text: string, o: { secrets: boolean; names: boolean; also?: string[] }): Cleaned {
  let secrets = 0, names = 0;
  if (o.secrets) {
    const hide = () => { secrets++; return '[secret]'; };
    for (const s of SHAPES) text = text.replace(s, hide);
    text = text.replace(NAMED, (all, before: string, value: string) => (value.startsWith('[secret]') || /^(?:true|false|null|undefined|string|process\.env\S*|os\.environ\S*)$/i.test(value) ? all : (secrets++, `${before}[secret]`)));
    text = text.replace(BEARER, (_a, w: string, gap: string) => (secrets++, `${w}${gap}[secret]`)).replace(IN_ADDRESS, (all, a: string, v: string, b: string) => (v === '[secret]' ? all : (secrets++, `${a}[secret]${b}`)));
  }
  if (o.names) {
    text = text.replace(HOMES, (all, before: string, who: string) => (KEPT.has(who.toLowerCase()) ? all : (names++, `${before}someone`))).replace(MAIL, (all) => (/@(?:example\.(?:com|org)|users\.noreply\.github\.com)$/i.test(all) ? all : (names++, 'someone@example.com')));
    for (const n of [...(o.also ?? [])].filter((x) => x.trim().length > 2).sort((a, b) => b.length - a.length)) {
      const word = n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${word}(?![\\p{L}\\p{N}_])`, 'giu'), () => { names++; return 'someone'; });
    }
  }
  return { text, secrets, names };
}
