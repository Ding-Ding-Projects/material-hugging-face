// Copies the built web app into the desktop app. Fails if the web app has not been built.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const from = fileURLToPath(new URL('../../ui/dist', import.meta.url));
const to = fileURLToPath(new URL('../app-ui', import.meta.url));
if (!existsSync(`${from}/index.html`)) { console.error('The web app is not built. Run: npm run build -w ui'); process.exit(1); }
execFileSync(process.execPath, [fileURLToPath(new URL('../../scripts/build-facts.mjs', import.meta.url))], { stdio: 'inherit' });
const editor = fileURLToPath(new URL('../../ui/dist-editor', import.meta.url)), editorTo = fileURLToPath(new URL('../app-editor', import.meta.url));
if (!existsSync(`${editor}/index.html`)) { console.error('The text editor is not built. Run: npm run build -w ui'); process.exit(1); }
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
rmSync(editorTo, { recursive: true, force: true });
cpSync(editor, editorTo, { recursive: true });
// The licences of what the editor is made of go with it.
for (const [from, to] of [['tinymce/license.txt', 'tinymce-license.txt'], ['tinymce/notices.txt', 'tinymce-notices.txt'], ['turndown/LICENSE', 'turndown-license.txt'], ['dompurify/LICENSE', 'dompurify-license.txt']]) cpSync(fileURLToPath(new URL(`../../node_modules/${from}`, import.meta.url)), `${editorTo}/${to}`);
console.log(`Copied the web app into ${to}`);
// The page that this app can host: its server, and the finished page. What the page shares with the app,
// such as the fonts, is only named, and taken from the app when the page is put up.
const remote = fileURLToPath(new URL('../../remote', import.meta.url)), remoteTo = fileURLToPath(new URL('../app-remote', import.meta.url)), have = (d) => (existsSync(d) ? readdirSync(d) : []);
if (!existsSync(`${remote}/dist/index.html`)) { console.error('The page to host is not built. Run: npm run build'); process.exit(1); }
rmSync(remoteTo, { recursive: true, force: true }); mkdirSync(remoteTo);
for (const part of ['server', 'shared', 'Dockerfile', 'dist']) cpSync(`${remote}/${part}`, `${remoteTo}/${part === 'dist' ? 'web' : part}`, { recursive: true });
const shared = have(`${remoteTo}/web/assets`).filter((f) => existsSync(`${to}/assets/${f}`) && readFileSync(`${to}/assets/${f}`).equals(readFileSync(`${remoteTo}/web/assets/${f}`)));
for (const f of shared) rmSync(`${remoteTo}/web/assets/${f}`);
writeFileSync(`${remoteTo}/web/from-app.json`, JSON.stringify(shared)); console.log(`Copied the page to host, with ${shared.length} files taken from the app`);
