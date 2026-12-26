// File patterns as the libraries of Hugging Face read them: * and ? also cross folders.
export function globTest(pattern: string): (path: string) => boolean {
  const p = pattern.trim(), re = new RegExp(`^${(p.endsWith('/') ? `${p}*` : p).replace(/[.+^${}()|\\]/g, '\\$&').replace(/\[!/g, '[^').replace(/\*+/g, '.*').replace(/\?/g, '.')}$`, 's');
  return (path) => re.test(path);
}
const tests = (text: string) => text.split(/[\n,]/).map((x) => x.trim()).filter(Boolean).flatMap((x) => { try { return [globTest(x)]; } catch { return []; } });
/** What stays of a list: only what fits the first patterns, when there are any, and nothing that fits the second. */
export function sift<T extends { path: string }>(list: T[], only: string, leave: string): T[] {
  const a = tests(only), b = tests(leave);
  return a.length || b.length ? list.filter((f) => (!a.length || a.some((t) => t(f.path))) && !b.some((t) => t(f.path))) : list;
}
