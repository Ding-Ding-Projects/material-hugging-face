// Turns the answer of GitHub into one entry for each version, newest first.
const KINDS = [['setup', /-Setup\.exe$/], ['online', /-Online-Installer\.exe$/], ['portable', /-portable\.exe$/], ['ext', /browser-extension\.zip$/], ['sumsWin', /^SHA256SUMS\.txt$/], ['deb', /\.deb$/], ['appimage', /\.AppImage$/], ['tar', /-portable\.tar\.gz$/], ['sumsLinux', /^SHA256SUMS-linux\.txt$/]];
const HOME = 'https://github.com/Ding-Ding-Projects/material-hugging-face/releases/download/';
export function pick(list) {
  const by = new Map();
  for (const r of list) {
    const m = /^desktop-(?:linux-)?v(\d+\.\d+\.\d+)-/.exec(r.tag_name || '');
    if (!m || r.draft || r.prerelease) continue;
    const e = by.get(m[1]) || { v: m[1], date: r.published_at, files: {} };
    if (r.published_at > e.date) e.date = r.published_at;
    for (const a of r.assets || []) { const k = KINDS.find(([, re]) => re.test(a.name)); if (k && a.browser_download_url.startsWith(HOME)) e.files[k[0]] = { name: a.name, size: a.size, url: a.browser_download_url }; }
    by.set(m[1], e);
  }
  const num = (v) => v.split('.').reduce((n, x) => n * 1e4 + +x, 0);
  return [...by.values()].filter((e) => e.files.setup && e.files.portable).sort((a, b) => num(b.v) - num(a.v));
}
