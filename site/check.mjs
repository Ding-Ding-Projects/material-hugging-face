// Opens the built page in a real browser and tries it. Usage: node site/check.mjs <chromium|webkit|firefox> [part of parts] e.g. 1/3
// Playwright is looked for in PLAYWRIGHT (a folder with node_modules) or beside this file.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, statSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
const dist = new URL('dist/', import.meta.url).pathname, BASE = '/material-hugging-face/', name = process.argv[2] || 'chromium', only = process.argv[3], shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', woff2: 'font/woff2', zip: 'application/zip', txt: 'text/plain' }, asked = new Set(), missing = new Set();
const server = createServer((q, r) => { const p = decodeURIComponent(q.url.split(/[?#]/)[0]); let f = dist + p.slice(BASE.length); if (p.startsWith(BASE) && existsSync(f) && statSync(f).isDirectory()) f += 'index.html'; if (!p.startsWith(BASE) || !existsSync(f)) { missing.add(p); r.writeHead(404); return r.end(); } asked.add(p.slice(BASE.length)); r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); r.end(readFileSync(f)); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`, home = origin + BASE;
const need = createRequire((process.env.PLAYWRIGHT || new URL('./', import.meta.url).pathname) + '/');
const pw = need('playwright'); let fails = 0, done = 0;
const ok = (c, what, more = '') => { done++; if (!c) { fails++; console.error('FAILED ' + what + (more ? ': ' + (typeof more === 'string' ? more : JSON.stringify(more)) : '')); } };
const browser = process.env.ELECTRON ? null : await pw[name].launch(); let electron;
if (process.env.ELECTRON) { const { open } = await import(process.env.ELECTRON); electron = await open(); }
const built = JSON.parse(/id="data">(.*?)<\/script>/s.exec(readFileSync(dist + 'index.html', 'utf8'))[1]);
const COUNT = built.groups.reduce((n, g) => n + g.n, 0); // designs on the page
const answer = built.releases.slice(0, 3).flatMap((r) => [{ tag_name: `desktop-v${r.v}-1-x`, published_at: r.date, assets: Object.values(r.files).filter((f) => !/linux/i.test(f.name)) }, { tag_name: `desktop-linux-v${r.v}-1-x`, published_at: r.date, assets: Object.values(r.files).filter((f) => /linux/i.test(f.name)) }]).map((r) => ({ ...r, assets: r.assets.map((a) => ({ name: a.name, size: a.size, browser_download_url: a.url })) }));
async function open(o = {}) {
  let p, close; const noise = [];
  if (electron) { p = await electron.page(o.w || 1280, o.h || 800); await p.emulateMedia({ colorScheme: o.dark ? 'dark' : 'light', reducedMotion: o.calm ? 'reduce' : 'no-preference' }); close = () => p.close(); }
  else { const c = await browser.newContext({ viewport: { width: o.w || 1280, height: o.h || 800 }, colorScheme: o.dark ? 'dark' : 'light', reducedMotion: o.calm ? 'reduce' : 'no-preference', locale: 'en-GB', ...(o.phone ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', hasTouch: true, ...(name === 'firefox' ? {} : { isMobile: true }) } : {}) }); p = await c.newPage(); close = () => c.close(); }
  p.on('pageerror', (e) => noise.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/api\.github\.com|Failed to load resource|ERR_FAILED|status=2152398850/.test(m.text())) noise.push(m.text()); });
  await p.route('https://api.github.com/**', (r) => (o.offline ? r.abort() : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(answer) })));
  await p.goto(home + (o.path || '')); await p.evaluate((s) => { for (const [k, v] of Object.entries({ theme: null, look: null, ...s })) v ? localStorage.setItem('mhf.' + k, v) : localStorage.removeItem('mhf.' + k); sessionStorage.clear(); }, o.set || {}); await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
  return { p, noise, close };
}
// Nothing may stick out of the window, out of its button, or be cut off.
const layout = () => {
  const bad = [], W = document.documentElement.clientWidth; if (document.documentElement.scrollWidth > W + 1) bad.push(`page is ${document.documentElement.scrollWidth} wide in ${W}`);
  const show = (e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)} "${e.textContent.trim().slice(0, 30)}"`;
  for (const e of document.querySelectorAll('.h-body *')) {
    if (e.closest('svg,iframe,.h-sr,.h-skip,script') || !e.checkVisibility?.({ visibilityProperty: true })) continue;
    const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()); if (!words) continue;
    const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); if (!r.width) continue;
    const scroller = e.closest('.h-tabs,.h-log,.h-opts,.h-sheet'); if (!scroller && (r.right > W + 1 || r.left < -1)) bad.push('outside the window: ' + show(e));
    const b = e.closest('button,.h-btn,.h-tab,.h-pill,.h-opt,.h-mi,.h-msg'); if (b) { const q = b.getBoundingClientRect(); if (r.right > q.right + 1 || r.left < q.left - 1 || r.bottom > q.bottom + 3 || r.top < q.top - 3) bad.push('outside its button: ' + show(e)); }
    const c = getComputedStyle(e); if (/hidden|clip/.test(c.overflowX) && e.scrollWidth > e.clientWidth + 1) bad.push('cut off: ' + show(e));
  }
  const ctl = [...document.querySelectorAll('.h-body a[href],.h-body button')].filter((e) => e.checkVisibility?.() && !e.closest('.h-tabs') && !e.matches('.h-frame-btn,.h-cap,.h-skip')).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width);
  for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) { const [a, r] = ctl[i], [b, s] = ctl[j]; if (a.contains(b) || b.contains(a)) continue; const x = Math.min(r.right, s.right) - Math.max(r.left, s.left), y = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top); if (x > 2 && y > 2 && getComputedStyle(a).position !== 'sticky' && !a.closest('.h-bar') && !b.closest('.h-bar')) bad.push(`overlap: ${show(a)} and ${show(b)}`); }
  return bad;
};
// Words against what is behind them, by the WCAG formula.
const contrast = () => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), px = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }, bad = [];
  for (const e of document.querySelectorAll('.h-body *')) {
    if (e.closest('svg,iframe,.h-skip,script') || !e.checkVisibility?.() || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
    let bg = [255, 255, 255], chain = [], o = 1; for (let x = e; x; x = x.parentElement) { chain.push(px(getComputedStyle(x).backgroundColor)); o *= +getComputedStyle(x).opacity; } for (const c of chain.reverse()) { const a = c[3] / 255; bg = bg.map((v, i) => v + (c[i] - v) * a); }
    const s = getComputedStyle(e), f = px(s.color), fg = bg.map((v, i) => v + (f[i] - v) * (f[3] / 255) * o), a = lum(fg), b = lum(bg), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 600);
    if (k < (big ? 3 : 4.5)) bad.push(`${k.toFixed(2)} ${e.className} "${e.textContent.trim().slice(0, 24)}"`);
  }
  return [...new Set(bad)];
};
const parts = {
  async layout() {
    for (const path of ['', 'yue/']) for (const look of [null, 'plain']) { const { p, close, noise } = await open({ path, set: { look }, calm: true, phone: false }); for (const w of [320, 390, 600, 820, 1024, 1280, 1680]) { await p.setViewportSize({ width: w, height: 844 }); await p.waitForTimeout(120); const b = await p.evaluate(layout); ok(!b.length, `layout ${path || 'en/'} ${look || 'modern'} ${w}`, b.slice(0, 6)); if (shots && [390, 1280].includes(w)) await p.screenshot({ path: `${shots}/${name}-${path ? 'yue' : 'en'}-${look || 'modern'}-${w}.png`, fullPage: true }); } ok(!noise.length, 'quiet console', noise.slice(0, 3)); await close(); }
  },
  async colours() {
    for (const look of [null, 'plain']) for (const dark of [false, true]) { const { p, close } = await open({ dark, set: { look }, calm: true }); await p.locator('#options').click(); const b = await p.evaluate(contrast); ok(!b.length, `contrast ${look || 'modern'} ${dark ? 'dark' : 'light'}`, b.slice(0, 8)); await close(); }
  },
  async phone() {
    const { p, close, noise } = await open({ w: 390, h: 844, phone: true });
    if (!electron) { ok(await p.locator('#phone').isVisible(), 'a phone gets the send button'); }
    await p.locator('#options').click(); let b = await p.evaluate(layout); ok(!b.length, 'page options on a phone', b.slice(0, 5)); if (shots) await p.screenshot({ path: `${shots}/${name}-phone-options.png` });
    await p.locator('[data-lb=lang] .h-lb-b').click(); ok(await p.locator('[data-lb=lang] .h-opt').count() === 2, 'two languages'); await p.waitForTimeout(450); if (shots) await p.screenshot({ path: `${shots}/${name}-phone-language.png` });
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); ok(!(await p.locator('#sheet').count()), 'Escape closes the options');
    await p.locator('.h-tab').nth(4).click(); await p.locator('#stage iframe').waitFor(); await p.locator('#stage').scrollIntoViewIfNeeded(); await p.waitForTimeout(700); if (shots) await p.screenshot({ path: `${shots}/${name}-phone-stage.png` });
    await p.locator('#feat-open').click(); await p.locator('dialog[open]').waitFor(); await p.waitForTimeout(700); b = await p.evaluate(layout); ok(!b.length, 'viewer on a phone', b.slice(0, 5)); if (shots) await p.screenshot({ path: `${shots}/${name}-phone-viewer.png` });
    ok(await p.locator('[data-w=narrow]').getAttribute('aria-pressed') === 'true', 'narrow first on a phone'); await p.locator('[data-act=close-view]').click();
    for (const id of ['version', 'group']) { await p.locator(`#lb-${id}`).click(); await p.waitForTimeout(500); const r = await p.locator('.h-pop').boundingBox(); ok(r.x >= 0 && r.x + r.width <= 391, `list ${id} fits a phone`, r); const s = await p.evaluate(layout); const s2 = s.filter((x) => !x.startsWith('overlap')); ok(!s2.length, `layout with list ${id} open`, s2.slice(0, 4)); if (shots) await p.screenshot({ path: `${shots}/${name}-phone-${id}.png` }); await p.keyboard.press('Escape'); }
    ok(!noise.length, 'quiet console on a phone', noise.slice(0, 3)); await close();
  },
  async lists() {
    const { p, close, noise } = await open(); const n = () => p.locator('.h-pop .h-opt').count();
    await p.locator('#lb-group').focus(); await p.keyboard.press('ArrowDown'); ok((await n()) === built.groups.length + 1, 'all groups listed'); ok(await p.evaluate(() => document.activeElement.id) === 'lbq-group', 'typing goes to the search');
    await p.keyboard.type('tools'); ok((await n()) === 1, 'search narrows the list'); await p.keyboard.press('Enter'); ok(/Built-in tools/.test(await p.locator('#lb-group').textContent()), 'Enter chooses'); ok((await p.locator('#gal>li:visible').count()) > 0 && /14/.test(await p.locator('#dcount').textContent()), 'the gallery follows the group'); ok(await p.evaluate(() => document.activeElement.id) === 'lb-group', 'focus goes back');
    await p.locator('#lb-group').click(); await p.locator('.h-pop .h-rx').click(); await p.keyboard.type('^(chat|hub)$'); ok((await n()) === 2, 'a pattern works'); await p.locator('.h-pop input').fill('(cha'); ok(/not finished/.test(await p.locator('.h-pop .h-lb-s').textContent()), 'a broken pattern is explained'); await p.locator('.h-pop input').fill('zebra'); ok((await n()) === 0, 'nothing found'); await p.keyboard.press('Escape'); ok(!(await p.locator('.h-pop').count()), 'Escape closes the list');
    await p.locator('#lb-group').click(); await p.keyboard.press('ArrowUp'); await p.locator('.h-opt').first().click(); await p.locator('#dq').fill('minecraft'); ok(/^1 design$/.test(await p.locator('#dcount').textContent()), 'one design found'); await p.locator('#dq').fill('qqqq'); ok(await p.locator('#dnone').isVisible(), 'nothing found is said'); await p.locator('#dq').fill('');
    const c0 = await p.locator('#gal>li:visible').count(); await p.locator('#more').click(); ok((await p.locator('#gal>li:visible').count()) > c0, 'show more');
    await p.locator('#lb-version').click(); await p.keyboard.type(built.releases[1].v); await p.keyboard.press('Enter'); ok((await p.locator('[data-row=setup] a').getAttribute('href')) === built.releases[1].files.setup.url, 'an older version changes the files'); ok((await p.locator('#primary').getAttribute('href')) === built.releases[0].files[(await p.locator('#primary').getAttribute('data-file'))].url, 'the first button keeps the newest');
    await p.locator('#lb-version').click(); await p.mouse.click(5, 300); ok(!(await p.locator('.h-pop').count()), 'a press beside it closes the list'); ok(!noise.length, 'quiet console', noise.slice(0, 3)); await close();
  },
  async tour() {
    const { p, close, noise } = await open({ h: 900 });
    ok(await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px "Google Sans Flex"') && [...document.fonts].some((f) => f.status === 'loaded'); }), 'the letters are there'); await p.locator('.h-tab').first().focus(); await p.keyboard.press('ArrowDown'); ok(await p.locator('.h-tab').nth(1).getAttribute('aria-selected') === 'true', 'arrow keys move between parts'); await p.keyboard.press('End'); ok(/plain/i.test(await p.locator('#feat-t').textContent()), 'End goes to the last');
    await p.locator('.h-tab').first().click(); const f = p.frameLocator('#stage iframe'); await f.locator('.app').waitFor(); await p.waitForTimeout(300); ok(await f.locator('.app.light').count() === 1, 'the design is light with the page');
    await p.locator('#options').click(); await p.locator('[data-theme=dark]').click(); await p.waitForTimeout(900); ok(await p.evaluate(() => document.documentElement.classList.contains('dark')), 'dark colours'); ok(await f.locator('.app.light').count() === 0, 'the design turns dark with it'); if (shots) await p.screenshot({ path: `${shots}/${name}-dark-options.png` });
    await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.ready === '1'); ok(await p.evaluate(() => document.documentElement.classList.contains('dark')), 'dark is remembered');
    await p.locator('#options').click(); await p.locator('[data-act=plain]').click(); ok(await p.waitForFunction(() => getComputedStyle(document.body).fontFamily.startsWith('system-ui'), null, { timeout: 5000 }).then(() => true, () => false), 'plain look'); ok(await p.locator('iframe').count() === 0, 'plain look opens no designs'); ok(await p.locator('#gal>li:visible').count() === COUNT, 'plain look lists every design'); await p.locator('[data-act=plain]').click(); ok(await p.waitForFunction(() => getComputedStyle(document.body).fontFamily.includes('Google Sans Flex'), null, { timeout: 5000 }).then(() => true, () => false), 'back to modern');
    await p.locator('[data-lb=lang] .h-lb-b').click(); await p.keyboard.type('canto'); await Promise.all([p.waitForURL('**/yue/'), p.keyboard.press('Enter')]); ok(/視窗/.test(await p.locator('h1').textContent()), 'Cantonese page'); ok(!noise.length, 'quiet console', noise.slice(0, 3)); await close();
  },
  async viewer() {
    const { p, close, noise } = await open({ h: 900 });
    await p.locator('#gal a').first().click(); await p.locator('dialog[open]').waitFor(); ok(/#design=app\//.test(p.url()), 'the address names the design'); const a = await p.locator('#view-t').textContent(); await p.keyboard.press('ArrowRight'); ok((await p.locator('#view-t').textContent()) !== a, 'arrow key opens the next'); await p.frameLocator('dialog iframe').locator('body').waitFor(); await p.waitForTimeout(500); if (shots) await p.screenshot({ path: `${shots}/${name}-viewer.png` });
    await p.locator('[data-w=narrow]').click(); ok(await p.locator('dialog iframe').evaluate((x) => x.style.width) === '440px', 'narrow'); await p.locator('[data-act=prev]').click(); ok((await p.locator('#view-t').textContent()) === a, 'previous'); await p.locator('[data-act=close-view]').focus(); await p.keyboard.press('Escape'); await p.waitForFunction(() => !location.hash.startsWith('#design='), null, { timeout: 5000 });
    await p.goto(home + '#design=page/Phone'); await p.reload(); await p.locator('dialog[open]').waitFor({ timeout: 5000 }).catch(() => ok(false, 'a design opens from its link', noise)); ok(/phone/i.test(await p.locator('#view-t').textContent()), 'a link opens a design'); ok(!noise.length, 'quiet console', noise.slice(0, 3)); await close();
  },
  async moments() {
    const { p, close, noise } = await open({ h: 900 });
    const d0 = await p.locator('#cookie path').getAttribute('d'); await p.waitForTimeout(1500); await p.locator('[data-ask="1"]').click(); await p.locator('[data-ask="2"]').click(); await p.waitForTimeout(600); ok((await p.locator('#cookie path').getAttribute('d')) !== d0, 'the shape moves'); if (shots) await p.screenshot({ path: `${shots}/${name}-thinking.png` });
    await p.waitForFunction((x) => [...document.querySelectorAll('.h-ai')].filter((m) => m.textContent === x).length, built.t.demo[2].a, { timeout: 20000 }); ok(await p.locator('.h-ai').count() === 3, 'both questions were answered, one after the other'); const l = await p.evaluate(layout); ok(!l.length, 'layout of a full chat', l.slice(0, 5));
    await p.locator('.h-hero h1').click({ button: 'right' }); ok(await p.locator('.h-ctx').isVisible(), 'own menu on a right click'); if (shots) { await p.waitForTimeout(450); await p.screenshot({ path: `${shots}/${name}-menu.png` }); } await p.keyboard.press('ArrowDown'); await p.keyboard.press('Escape'); ok(!(await p.locator('.h-ctx').count()), 'Escape closes the menu'); await p.locator('.h-foot a').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(250); await p.locator('.h-foot a').first().click({ button: 'right' }); ok(await p.locator('.h-ctx [data-do=open]').count() === 1, 'a link has its own choices'); await p.keyboard.press('Escape');
    await p.evaluate(() => document.addEventListener('click', (e) => { if (e.target.closest('a[data-file]')) setTimeout(() => {}, 0); }, true)); await p.evaluate(() => { for (const a of document.querySelectorAll('a[data-file]')) a.addEventListener('click', (e) => { window.went = a.href; a.removeAttribute('href'); setTimeout(() => (a.href = window.went), 50); }, { once: true }); });
    await p.evaluate(() => scrollTo(0, 0)); await p.locator('#primary').click(); await p.waitForTimeout(760); if (shots) await p.screenshot({ path: `${shots}/${name}-leap.png` }); await p.locator('.h-snack').waitFor({ timeout: 6000 }); ok(/\.(exe|AppImage), \d+ MB/.test(await p.locator('.h-snack').textContent()), 'the download is named'); ok(/releases\/download\/.*(Setup\.exe|AppImage)$/.test(await p.evaluate(() => window.went)), 'the button leads to the file'); await p.waitForTimeout(500); if (shots) await p.screenshot({ path: `${shots}/${name}-snack.png` }); ok(!noise.length, 'quiet console', noise.slice(0, 3)); await close();
    const q = await open({ calm: true }); const s0 = await q.p.locator('#cookie path').getAttribute('d'); await q.p.locator('[data-ask="1"]').click(); await q.p.waitForTimeout(300); ok((await q.p.locator('#cookie path').getAttribute('d')) === s0 && (await q.p.locator('.h-ai').last().textContent()) === built.t.demo[1].a, 'with less motion the answer is there at once and nothing moves'); await q.close();
    const z = await open({ offline: true }); await z.p.locator('#offline').waitFor({ state: 'visible' }); ok((await z.p.locator('[data-row=setup] a').getAttribute('href')) === built.releases[0].files.setup.url, 'without GitHub the built-in list still works'); await z.close();
  },
  async tries() {
    const { p, close, noise } = await open({ h: 900 }); const text = (q) => p.locator(q).first().textContent();
    await p.locator('#app-find').click(); await p.locator('#mq').fill('speech'); ok(await p.locator('.h-mod').count() === 1, 'the demo search finds by kind'); await p.locator('#mq').fill('phi'); await p.locator('[data-take]').click(); ok(await p.locator('[data-take]').getAttribute('aria-disabled') === 'true', 'a taken model is ticked'); ok(await text('#load-n') === '3', 'the tab counts three downloads'); await p.locator('#mq').fill('zebra'); ok(await p.locator('#mods .h-empty').isVisible(), 'nothing found is said');
    await p.locator('#app-find').focus(); await p.keyboard.press('ArrowRight'); ok(await p.locator('#pane-loads').isVisible(), 'arrow keys move between the tabs of the demo'); const now = () => p.locator('.h-load .h-prog').evaluateAll((l) => l.map((x) => +x.getAttribute('aria-valuenow'))); const a = await now(); await p.waitForTimeout(1300); const b = await now(); ok(b.filter((x, i) => x > a[i]).length === 3, 'three downloads move at once', [a, b]); if (shots) await p.screenshot({ path: `${shots}/${name}-loads.png` });
    await p.locator('.h-load').nth(1).locator('button').click(); const c = await now(); await p.waitForTimeout(900); const d = await now(); ok(d[1] === c[1] && d[0] > c[0], 'one pauses, the others go on'); ok(/Resume/.test(await p.evaluate(() => document.activeElement.getAttribute('aria-label'))), 'focus stays on the button');
    await p.locator('#cmp-go').click(); await p.waitForFunction((x) => [...document.querySelectorAll('.h-cmp-a p')].every((e, i) => e.textContent === x[i]), built.t.cmp.map((x) => x.a), { timeout: 20000 });
    await p.locator('#mem').fill('10'); ok(/too much/.test(await text('#mem-say')), '70 billion is too big for 16 GB', await text('#mem-say')); await p.locator('[data-have="64"]').click(); ok(/fits/.test(await text('#mem-say')), 'and fits in 64 GB', await text('#mem-say'));
    await p.locator('[data-mood=bad]').click(); ok(await p.locator('#rows tr').count() === 2 && /2 of 8/.test(await text('#rows-n')), 'a bar filters the rows'); await p.locator('[data-mood=bad]').click(); ok(await p.locator('#rows tr').count() === 5, 'and lets go');
    await p.locator('#step').fill('40'); ok(/by heart/.test(await text('#train-say')), 'the end of the training is explained'); await p.locator('#hours').fill('10'); ok(await text('#pay-n') === '$6.00', 'the price follows the hours');
    await p.locator('.h-space:not([aria-disabled])').first().click(); await p.waitForFunction(() => document.querySelectorAll('.h-space.on').length === 5, null, { timeout: 5000 }); const pic = await p.locator('#pic').innerHTML(); await p.locator('#pic-go').click(); ok(await p.locator('#pic').innerHTML() !== pic, 'another picture');
    await p.locator('[data-con=Codex]').click(); await p.locator('#con-go').click(); await p.waitForFunction(() => /Codex now uses/.test(document.querySelector('#con-say').textContent), null, { timeout: 9000 }); await p.locator('#con-go').click(); ok(/back/.test(await text('#con-say')), 'disconnecting puts it back');
    await p.locator('[data-seed="2"]').click(); await p.locator('[data-corner=square]').click(); ok(await p.locator('#try-look').evaluate((x) => x.style.getPropertyValue('--k')) === '#7b3f8f', 'a colour is picked'); await p.locator('.h-toolbox a').first().click(); await p.locator('dialog[open]').waitFor(); ok(/converter/i.test(await text('#view-t')), 'a tool opens its design'); ok(!noise.length, 'quiet console', noise.slice(0, 3)); await close();
  },
  // Scrolls like a thumb on a phone and looks for bare stretches and for designs that never come.
  async full() {
    for (const look of [null, 'plain']) { const { p, close } = await open({ w: 390, h: 844, phone: true, set: { look } }); let worst = 0, grey = 0;
      const H = await p.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y < H; y += 600) { await p.evaluate((v) => scrollTo(0, v), y); await p.waitForTimeout(150); }
      const gap = await p.evaluate(() => { const s = []; for (const e of document.querySelectorAll('main *,footer *')) { if (!e.checkVisibility()) continue; const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || e.matches('svg,iframe,button,input,.h-thumb,.h-frame,.h-tile,.h-chat,.h-hist i'); if (!own) continue; const r = e.getBoundingClientRect(); if (r.width && r.height) s.push([r.top + scrollY, r.bottom + scrollY]); } s.sort((a, b) => a[0] - b[0]); let end = document.querySelector('main').getBoundingClientRect().top + scrollY, big = 0; for (const [a, b] of s) { big = Math.max(big, a - end); end = Math.max(end, b); } return Math.round(big); }); worst = gap; ok(worst < 180, `no bare stretch on a phone, ${look || 'modern'}`, `${worst} pixels`);
      if (!look) { await p.locator('#gal').scrollIntoViewIfNeeded(); await p.waitForFunction(() => [...document.querySelectorAll('#gal>li:not([hidden]) iframe')].filter((f) => f.classList.contains('there')).length >= 6, null, { timeout: 15000 }).catch(() => { grey = 1; }); ok(!grey, 'the designs of the gallery appear'); if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${name}-phone-gallery.png` }); } } await close(); }
  },
  // Every design as a file: by hand from the page, and all of them from the zip, each opened alone with no network.
  async take() {
    const { p, close, noise } = await open({ h: 900 }); await p.evaluate(() => { window.made = []; window.named = []; addEventListener('click', (e) => { if (e.target.download) window.named.push(e.target.download); }, true); const f = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((x) => window.made.push(x)); return f.call(URL, b); }; });
    const z = readFileSync(dist + 'designs/all-designs.zip'), files = {}; let at = z.readUInt32LE(z.length - 6); while (z.readUInt32LE(at) === 0x02014b50) { const n = z.readUInt16LE(at + 28), name = z.toString('utf8', at + 46, at + 46 + n), size = z.readUInt32LE(at + 20), from = z.readUInt32LE(at + 42) + 30 + n; files[name] = inflateRawSync(z.subarray(from, from + size)).toString(); at += 46 + n; }
    const H = Object.keys(files).filter((f) => f.startsWith('html/')), S = Object.keys(files).filter((f) => f.startsWith('svg/')); ok(H.length === COUNT && S.length === COUNT && /MIT License/.test(files['LICENSE.txt']), 'the zip holds every design twice, and the licence', [H.length, S.length]);
    const first = p.locator('#gal>li').first(), file = await first.locator('.h-take1').getAttribute('data-file2');
    // Safari saves the file too, but the tool that drives it here is not told, so there the pressed link counts.
    for (const [kind, i] of [['html', 0], ['svg', 1]]) { const got = electron || name === 'webkit' ? null : p.waitForEvent('download', { timeout: 30000 }); got?.catch(() => {}); await first.locator('.h-take1').click(); ok(await p.locator('.h-down .h-mi').count() === 2, 'two kinds to choose from'); if (shots && !i) { await p.waitForTimeout(400); await p.screenshot({ path: `${shots}/${name}-take.png` }); } if (i) await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForFunction((n) => window.made.length > n, i, { timeout: 30000 }).catch(async (e) => { throw new Error(`no ${kind}: ${await p.locator('.h-snack').allInnerTexts()} ${e}`); }); ok(await p.evaluate((n) => window.made[n], i) === files[`${kind}/${file}.${kind}`], `the ${kind} from the page is the one in the zip`); ok((got ? (await got).suggestedFilename() : await p.evaluate((n) => window.named[n], i)) === `${file}.${kind}`, 'the file has its name'); await p.waitForFunction((n) => document.querySelector('.h-snack')?.textContent.includes(n), `${file}.${kind}`, { timeout: 9000 }); }
    ok(await p.evaluate(() => !document.querySelector('.h-down')), 'the menu closes'); await first.locator('a').click(); await p.locator('dialog [data-act=take]').click(); ok(await p.locator('dialog .h-down').isVisible(), 'the opened design has the same choice'); await p.keyboard.press('Escape'); ok(await p.locator('dialog[open]').count() === 1 && !(await p.locator('.h-down').count()), 'Escape closes only the menu'); ok(!noise.length, 'quiet console', noise.slice(0, 3)); await close();
    const dir = mkdtempSync(tmpdir() + '/designs-'), q = await open({ w: 1440, h: 900 }), asked = []; q.p.on('request', (r) => { if (!/^(file|data|blob|about):/.test(r.url())) asked.push(r.url()); });
    for (const f of [H[0], H[9], H[60], H[COUNT - 1], H[111]]) { writeFileSync(`${dir}/one.html`, files[f]); await q.p.goto(`file://${dir}/one.html`); const r = await q.p.evaluate(async () => { await document.fonts.ready; return { h: document.body.scrollHeight, font: [...document.fonts].filter((x) => x.status === 'loaded').length, app: document.querySelector('.app')?.classList.contains('light') ?? true }; }); ok(r.h > 300 && (r.font > 0 || /plain/.test(f)) && r.app, `${f} opens alone`, r); } ok(!asked.length, 'the files ask for nothing outside', asked.slice(0, 3)); await q.close();
    const v = await open({ calm: true }); const wrong = []; for (let i = 0; i < S.length; i += 12) wrong.push(...await v.p.evaluate((list) => list.filter(([, x]) => new DOMParser().parseFromString(x, 'image/svg+xml').querySelector('parsererror')).map(([n]) => n), S.slice(i, i + 12).map((n) => [n, files[n]]))); ok(!wrong.length, 'every picture is well formed', wrong.slice(0, 4));
    writeFileSync(`${dir}/one.svg`, files[S[3]]); await v.p.goto(`file://${dir}/one.svg`); ok(await v.p.evaluate(() => document.querySelector('.app').getBoundingClientRect().height > 300), 'a picture opens alone'); if (shots) await v.p.screenshot({ path: `${shots}/${name}-svg.png` }); await v.close();
  },
  async nojs() {
    if (electron) return; const c = await browser.newContext({ javaScriptEnabled: false }), p = await c.newPage(); await p.goto(home); ok(await p.locator('#primary').getAttribute('href') === built.releases[0].files.setup.url, 'downloads work without scripts'); ok(await p.locator('#gal>li').count() === COUNT, 'designs are links without scripts'); await p.locator('summary').first().click(); ok(await p.locator('details p').first().waitFor({ timeout: 3000 }).then(() => true, () => false), 'questions open without scripts'); await c.close();
  },
  async links() {
    const pages = ['index.html', 'yue/index.html', '404.html']; let n = 0; const away = new Set();
    for (const f of pages) { const html = readFileSync(dist + f, 'utf8').replace(/<script[^>]*application\/json[\s\S]*?<\/script>/, ''), ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])); for (const [, u] of html.matchAll(/ (?:href|src)="([^"]+)"/g)) { n++; if (u.startsWith('#')) ok(ids.has(u.slice(1)), `${f}: ${u}`); else if (/^https:/.test(u)) away.add(u); else { const x = new URL(u, home + f); ok(existsSync(dist + x.pathname.slice(BASE.length)), `${f}: ${u}`); } } }
    for (const r of built.releases.slice(0, 1)) for (const f of Object.values(r.files)) away.add(f.url);
    if (process.env.ONLINE) await Promise.all([...away].filter((u) => !u.includes('github.io')).map(async (u) => { const r = await fetch(u, { method: 'HEAD', redirect: 'follow' }).catch((e) => ({ status: String(e) })); ok(r.status === 200, `answers: ${u}`, String(r.status)); }));
    console.log(`${n} links in the page, ${away.size} lead away${process.env.ONLINE ? ' and were asked' : ''}`);
  },
};
const names = Object.keys(parts), run = only ? only.split(',') : names;
const one = async (k) => { try { await parts[k](); } catch (e) { fails++; console.error(`FAILED part ${k}: ${String(e).slice(0, 700)}`); } };
if (electron) for (const k of run) await one(k); else await Promise.all(run.map(one));
if (missing.size) { fails++; console.error('Not there: ' + [...missing].slice(0, 5)); }
await browser?.close(); await electron?.app.close(); server.close();
console.log(`${name}: ${done - fails < 0 ? 0 : done - fails} of ${done} checks passed`); process.exit(fails ? 1 : 0);
