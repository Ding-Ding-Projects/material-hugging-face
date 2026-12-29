// Opens the workshop in a real browser and tries every page. Usage: node site/check-workshop.mjs <chromium|webkit|firefox> [parts]
// Playwright is looked for in PLAYWRIGHT (a folder with node_modules) or beside this file.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
const dist = new URL('dist/', import.meta.url).pathname, BASE = '/material-hugging-face/', name = process.argv[2] || 'chromium', only = process.argv[3], shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', woff2: 'font/woff2', webp: 'image/webp', png: 'image/png', pdf: 'application/pdf', webmanifest: 'application/manifest+json', wasm: 'application/wasm' }, missing = new Set();
const server = createServer((q, r) => { const p = decodeURIComponent(q.url.split(/[?#]/)[0]); let f = dist + p.slice(BASE.length); if (existsSync(f) && statSync(f).isDirectory()) f += 'index.html'; if (!p.startsWith(BASE) || !existsSync(f)) { missing.add(p); r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'access-control-allow-origin': '*' }); r.end(readFileSync(f)); }); // GitHub Pages sends that last header too
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const home = `http://127.0.0.1:${server.address().port}${BASE}workshop/`, need = createRequire((process.env.PLAYWRIGHT || new URL('./', import.meta.url).pathname) + '/'), pw = need('playwright');
let fails = 0, done = 0, electron; const ok = (c, what, more = '') => { done++; if (!c) { fails++; console.error('FAILED ' + what + (more ? ': ' + (typeof more === 'string' ? more : JSON.stringify(more)) : '')); } };
const browser = process.env.ELECTRON ? null : await pw[name].launch(); if (process.env.ELECTRON) electron = await (await import(process.env.ELECTRON)).open();
const PAGES = ['home', 'tools', 'draw', 'downloads', 'designs', 'pictures', 'status', 'changelog', 'features', 'activity', 'notifications', 'appearance', 'locks', 'tickets', 'authenticator', 'confusion', 'help', 'questions', 'history', 'problems', 'settings'];
const TOOLS = ['converter', 'base64', 'types', 'json', 'web', 'writer', 'regex', 'colour', 'api'], KEY = 'material-hugging-face.settings.v1';
const site = JSON.parse(readFileSync(dist + 'workshop/site.json', 'utf8')), run = (n, c, s = 'completed') => ({ name: n, path: `.github/workflows/${n}.yml`, status: s, conclusion: c, run_started_at: site.built, updated_at: site.built, html_url: 'https://github.com/x', head_commit: { message: 'A change' }, id: 1, run_number: 1 });
const releases = site.releases.slice(0, 3).map((r) => ({ tag_name: `desktop-v${r.v}-1-abc`, name: r.v, body: '## New\n- One thing', html_url: 'https://github.com/Ding-Ding-Projects/material-hugging-face/releases', published_at: r.date, assets: [...Object.values(r.files), { name: 'RELEASES', size: 1 }, { name: 'App-full.nupkg', size: 1 }].map((f) => ({ name: f.name, size: f.size, browser_download_url: f.url ?? '' })) }));
export async function open(o = {}) {
  let p, close; const noise = [];
  if (electron) { p = await electron.page(o.w || 1280, o.h || 800); await p.emulateMedia({ colorScheme: o.dark ? 'dark' : 'light', reducedMotion: 'reduce' }); close = () => p.close(); }
  else { const c = await browser.newContext({ viewport: { width: o.w || 1280, height: o.h || 800 }, colorScheme: o.dark ? 'dark' : 'light', reducedMotion: 'reduce', locale: 'en-GB' }); p = await c.newPage(); close = () => c.close(); }
  p.setDefaultTimeout(8000);   p.on('pageerror', (e) => noise.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|status=2152398850|raw\.githubusercontent|due to access control|Sandbox access violation/.test(m.text())) noise.push(m.text().slice(0, 300)); });
  await p.route(/^https:/, (r) => { const u = r.request().url(); if (u.startsWith('https://huggingface.co/api/')) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[{"id":"demo/tea"}]' }); return /api\.github\.com/.test(u) ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(/\/releases/.test(u) ? releases : /\/jobs/.test(u) ? { jobs: [] } : { workflow_runs: [run('CI', 'success'), run('Landing page', 'success'), ...[60, 200, 140, 260].map((s, i) => ({ ...run('Desktop release', 'success'), run_started_at: new Date(Date.parse(site.built) - (i + 2) * 36e5).toISOString(), updated_at: new Date(Date.parse(site.built) - (i + 2) * 36e5 + s * 1e3).toISOString() }))] }) }) : r.abort(); });
  await p.goto(home); await p.evaluate(([k, s]) => { localStorage.clear(); if (s) localStorage.setItem(k, JSON.stringify(s)); }, [KEY, o.set && { glass: 'light', onboarded: true, tourDone: true, ...o.set }]); await p.goto(home + (o.at ? '#/' + o.at : '')); await p.reload(); await p.waitForSelector('.dock-page');
  return { p, noise, close };
}
const go = async (p, at) => { await p.evaluate((h) => { location.hash = '#/' + h; }, at); await p.waitForFunction((h) => [...document.querySelectorAll('.dock-page')].some((x) => x.dataset.route === h && x.checkVisibility()), at, { timeout: 8000 }); await p.waitForTimeout(250); };
const layout = () => { const W = document.documentElement.clientWidth, bad = []; if (document.documentElement.scrollWidth > W + 1) bad.push(`page is ${document.documentElement.scrollWidth} wide in ${W}`);
  for (const e of document.querySelectorAll('.dock-page *, .title-bar *, .rail *')) { if (e.closest('svg,iframe,md-icon,.wd-strip,pre,table,[role=tablist],.sub-tabs,.h-tabs') || !e.checkVisibility?.({ visibilityProperty: true }) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue; const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); if (r.width > 1 && r.right > W + 1) bad.push(`outside: ${e.tagName} "${e.textContent.trim().slice(0, 40)}" ${Math.round(r.right)}`); } return bad.slice(0, 5); };
const parts = {
  async pages() {
    for (const [tag, o] of [['wide', {}], ['phone', { w: 390, h: 844 }], ['yue', { w: 390, h: 844, dark: true, set: { language: 'yue' } }], ['plain', { set: { look: 'plain' } }]]) {
      const { p, noise, close } = await open(o);
      for (const at of [...PAGES, ...TOOLS.map((x) => 'tools/' + x)]) {
        try { await go(p, at); } catch (e) { ok(false, `${tag} ${at} opens`, String(e).slice(0, 200)); continue; }
        if (/^tools\/|designs|downloads|home|status|pictures/.test(at)) await p.waitForTimeout(500);
        const text = await p.evaluate(() => [...document.querySelectorAll('.dock-page')].filter((x) => x.checkVisibility()).map((x) => x.innerText).join('\n'));
        ok(text.trim().length > 40, `${tag} ${at} has something on it`, text); ok(!/undefined|\[object|NaN|\b(web|nav|set|x)\.[a-z]+\b/.test(text.replace(/web\.\w+\.app/g, '')), `${tag} ${at} has no broken words`, /.{0,40}(undefined|\[object|NaN|\b(web|nav|set|x)\.[a-z]+\b).{0,40}/.exec(text)?.[0]);
        const bad = await p.evaluate(layout); ok(!bad.length, `${tag} ${at} fits`, bad); if (shots) await p.screenshot({ path: `${shots}/w-${tag}-${at.replace('/', '-')}.png` });
      }
      ok(!noise.length, `${tag} says nothing in the console`, [...new Set(noise)].slice(0, 6)); await close();
    }
  },
  // Each tool does its job once, in the page, with nothing behind it.
  async tools() {
    const { p, noise, close } = await open({ set: {} }), page = p.locator('.dock-page:visible').last(), press = (n, o = {}) => page.getByRole('button', { name: n, ...o }).first().click(), shows = async (what, name, ms = 8000) => ok(await page.getByText(what).first().waitFor({ timeout: ms }).then(() => 1, () => 0), name, await page.innerText().catch(() => ''));
    await go(p, 'tools/base64'); await p.fill('#b64-input', 'Hello'); ok(await p.waitForFunction(() => document.querySelector('#b64-out').value === 'SGVsbG8=', null, { timeout: 5000 }).then(() => 1, () => 0), 'Base64 is right', await p.inputValue('#b64-out'));
    await go(p, 'tools/converter'); await p.locator('.dock-page:visible input[type=file]').first().setInputFiles({ name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('name,n\nHar gow,4\n') }); await shows(/list\.csv/, 'the converter takes a table');
    await go(p, 'tools/writer'); const f = p.frameLocator('.dock-page rich-text iframe'); await f.locator('#text').click({ timeout: 12000 }); await f.locator('#text').pressSequentially('Hello from here'); await p.waitForTimeout(1200); ok(await page.locator('rich-text').evaluate((e) => /Hello from here/.test(e.value)), 'the formatted editor hands over what was written');
    ok(await p.evaluate(() => { try { return !document.querySelector('.dock-page rich-text iframe').contentDocument; } catch { return true; } }), 'the frame of the editor is closed off from this page');
    await go(p, 'tools/api'); await page.getByRole('button', { name: /^GET\s*About a repository/ }).click(); await page.locator('.api-address').fill('https://huggingface.co/api/models?limit=1'); await press(/Send$/); await shows(/200/, 'the API client gets an answer');
    await go(p, 'tools/web'); await page.locator('md-outlined-text-field').first().evaluate((e) => { e.value = 'Tea house'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await press(/Start$/); await shows('Kept until this page closes', 'the site builder opens a site'); if (shots) await p.screenshot({ path: `${shots}/w-site.png` });
    await go(p, 'authenticator'); await page.locator('input[type=password]').first().fill('otpauth://totp/Demo:me?secret=JBSWY3DPEHPK3PXP&issuer=Demo'); await press('Add from address'); await shows(/\b\d{3} ?\d{3}\b/, 'a sign-in code is worked out'); if (shots) await p.screenshot({ path: `${shots}/w-code.png` });
    await go(p, 'tickets'); await page.locator('textarea').first().fill('The button is grey'); await press('Open ticket'); await shows('The button is grey', 'a ticket is kept');
    await go(p, 'confusion'); await shows('Help with confusing parts', 'the page with the bird has a plain name'); ok(await p.locator('.rail a[href="#/confusion"]').innerText() === '🐤', 'its button is the bird alone'); ok(await p.locator('.rail a[href="#/confusion"] .nav-label').getAttribute('aria-label') === 'Help with confusing parts', 'and is read aloud in words');
    await go(p, 'designs'); await page.locator('.row-check').nth(0).click(); await page.locator('.row-check').nth(1).click(); await p.evaluate(() => { window.made = []; const u = URL.createObjectURL; URL.createObjectURL = (b) => { window.made.push(b.type + b.size); return u.call(URL, b); }; }); await press('Save as pages'); await p.locator('dialog, [role=dialog]').getByRole('button', { name: 'Save as pages' }).last().click(); ok(await p.waitForFunction(() => window.made.some((m) => /^application\/zip\d{6}/.test(m)), null, { timeout: 15000 }).then(() => 1, () => 0), 'two designs come as one zip', await p.evaluate(() => window.made));
    await p.waitForTimeout(300); await p.keyboard.press('Control+Shift+F'); await p.locator('.palette').waitFor(); await p.keyboard.type('Base64'); await p.waitForTimeout(500); ok(await p.locator('.palette [role=option]').count() > 0, 'the search finds a tool'); await p.keyboard.press('Escape');
    await go(p, 'home'); await page.locator('.tool-card').first().click({ button: 'right' }); ok(await p.locator('.context-menu').isVisible(), 'a right click has a menu of its own'); await p.waitForTimeout(400); await p.keyboard.press('Escape'); ok(await p.locator('.context-menu').waitFor({ state: 'detached', timeout: 4000 }).then(() => 1, () => 0), 'and Escape closes it');
    await go(p, 'tools'); await page.locator('a.tool-card', { hasText: 'Virtual disks' }).click(); await shows('A VHD holds at most 2040 GB', 'the article about the tools for a computer opens');
    ok(!noise.length, 'the tools say nothing in the console', [...new Set(noise)].slice(0, 6)); await close();
  },
  // What a person changes stays changed: language, look, a lock, own words, the setup and the tour.
  async yours() {
    const { p, noise, close } = await open({ set: {} }), page = p.locator('.dock-page:visible').last(), kept = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY), press = (n) => page.getByRole('button', { name: n }).first().click();
    await go(p, 'home'); await press('Make it yours'); ok(await p.locator('.onboarding').isVisible(), 'the setup opens'); for (let i = 0; i < 4; i++) { await p.locator('.onboarding').getByRole('button', { name: 'Next' }).click(); await p.waitForTimeout(150); } await p.locator('.onboarding .ob-go').getByRole('button').last().click(); await p.locator('.onboarding').waitFor({ state: 'detached' }); ok((await kept()).onboarded, 'and ends');
    await press('Show me around'); ok(await p.locator('.tour-card h2').first().waitFor({ timeout: 4000 }).then(() => 1, () => 0), 'the tour starts'); await p.keyboard.press('Escape');
    await p.keyboard.press('Control+Shift+F'); await p.locator('.palette').waitFor(); await p.keyboard.type('Cantonese'); await p.waitForTimeout(500); await p.locator('.palette [role=option]', { hasText: 'Language: Cantonese' }).first().click(); await p.waitForTimeout(500); ok(await p.locator('.rail').innerText().then((x) => /工作室/.test(x)), 'the language changes from the search', (await kept()).language);
    await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.language = 'en'; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await p.reload(); await p.waitForSelector('.dock-page');
    await go(p, 'settings/connection'); await press('Use the plain look'); await p.waitForTimeout(500); ok(await p.evaluate(() => document.getElementById('plain-look').disabled === false && document.querySelector('.menu-bar')), 'the plain look comes with its menus'); await p.reload(); await p.waitForSelector('.menu-bar'); ok((await kept()).look === 'plain', 'and stays');
    await go(p, 'locks'); await press('Lock this page'); await p.waitForTimeout(400); ok(/Locked|Unlock|unlock/.test(await page.innerText()), 'a page can be locked', await page.innerText());
    await go(p, 'changelog'); await page.locator('.wd-change').first().waitFor().catch(() => {}); ok(await page.locator('.wd-change').count() > 0, 'each version has its changes'); await go(p, 'history'); ok(/look|language|Look|Language/.test(await page.innerText()), 'the changes are in the history');
    ok(!noise.length, 'nothing in the console', [...new Set(noise)].slice(0, 5)); await close();
  },
  // The list of features is true: every door opens a real page, and every count is what the list says.
  async features() {
    const list = JSON.parse(readFileSync(new URL('web/features.json', import.meta.url), 'utf8')), { p, close } = await open({ set: {} }), ids = new Set(PAGES);
    for (const f of list) { ok(f.en && f.yue && ['done', 'partly', 'not'].includes(f.state) && f.at && (f.state === 'done' || f.note?.length === 2), `the entry "${f.en}" is whole`); if (f.at.startsWith('../')) ok(existsSync(dist + f.at.slice(3)), `the file of "${f.en}" is there`); else ok(ids.has(f.at.slice(2).split('/')[0]), `"${f.en}" leads to a page`, f.at); }
    for (const at of [...new Set(list.map((f) => f.at).filter((a) => /^#\/(settings|help|tools)\/.+/.test(a)))]) { await go(p, at.slice(2)); ok(await p.evaluate((a) => { const d = [...document.querySelectorAll('.dock-page')].filter((x) => x.checkVisibility()).pop(), [, , s, i] = a.split('/'); return a.startsWith('#/settings') && s !== 'motion' ? !!d.querySelector(i ? '#setting-' + i : '.setting-item') : d.innerText.length > 150; }, at), `${at} shows what it says`); }
    await go(p, 'features'); const say = await p.locator('.dock-page:visible').last().evaluate((e) => [...e.querySelectorAll('md-filter-chip')].map((c) => c.label || c.textContent).join('|')); ok(say.includes(`Everything, ${list.length}`), 'the page counts them all', say.slice(0, 200)); await close();
    const html = readFileSync(dist + 'workshop/index.html', 'utf8'); for (const h of [html, readFileSync(dist + 'index.html', 'utf8'), readFileSync(dist + 'yue/index.html', 'utf8')]) ok(/og:image" content="https:\/\/[^"]+social-preview\.png\?v=/.test(h) && /summary_large_image/.test(h), 'a shared address has its picture');
    ok(readFileSync(dist + 'social-preview.png').equals(readFileSync(new URL('../social-preview.png', import.meta.url))), 'the picture is the one of the repository'); ok(readFileSync(dist + 'material-hugging-face-guide.pdf').subarray(0, 5).toString() === '%PDF-', 'the guide is a PDF');
    const off = readFileSync(dist + 'workshop/offline.js', 'utf8'), first = JSON.parse(/FIRST = (\[.*?\]);/.exec(off)[1]); ok(first.length > 5 && first.every((f) => f === './' || existsSync(dist + 'workshop/' + f)), 'every file kept for later is there');
  },
  // What a person chose on the start page comes along, and the first visit has nothing in the way.
  async first() {
    const { p, close } = await open(); ok(await p.locator('dialog[open], .onboarding').count() === 0, 'no window is in the way'); ok(await p.locator('.mr-tab').count() === 1, 'one tab is open');
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem('mhf.look', 'plain'); localStorage.setItem('mhf.theme', 'dark'); }); await p.reload(); await p.waitForSelector('.dock-page'); ok(await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('material-hugging-face.settings.v1')); return s.look === 'plain' && s.theme === 'dark'; }), 'the plain look and the dark colours come along'); await close();
  },
};
const list = only ? only.split(',') : Object.keys(parts), one = async (k) => { try { await parts[k](); } catch (e) { ok(false, `part ${k}`, String(e).slice(0, 600)); } };
if (electron) for (const k of list) await one(k); else await Promise.all(list.map(one));
ok(!missing.size, 'every file is there', [...missing].slice(0, 8)); await Promise.race([browser?.close() ?? electron.app.close(), new Promise((r) => setTimeout(r, 4000))]); server.close(); // unsent text can hold a window open
console.log(`${name}: ${done - fails} of ${done} checks of the workshop passed`); process.exit(fails ? 1 : 0);
