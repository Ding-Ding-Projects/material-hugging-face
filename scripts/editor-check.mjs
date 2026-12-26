// Opens the formatted text editor in the running app and tries the published attacks on TinyMCE 6 on it: pasted by hand,
// and handed to it without the app's own cleaning. Also checks that its frame reaches no bridge, no server and no page.
//   npm run build && node desktop/scripts/copy-ui.mjs && xvfb-run -a -s "-screen 0 1500x1000x24" node scripts/editor-check.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeHub } from '../desktop/test/fake-hub.mjs';

const ATTACKS = ['<a href="https://ok.example" data-mce-href="javascript:parent.hit=1">x</a>', '<img src="https://127.0.0.1:1/a.png" onerror="window.hit=2">', '<p>a</p><!--mce:protected %3Cscript%3Ewindow.hit=3%3C%2Fscript%3E--><p>b</p>', '<svg><g/onload=window.hit=4><foreignObject><p><svg><style><img src=x onerror=window.hit=4></style></svg></p></foreignObject></svg>', '<object data="data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\' onload=\'parent.hit=5\'/>" type="image/svg+xml"></object><embed src="data:text/html,x">', '<span class="mce-preview-object" data-mce-object="iframe" data-mce-p-src="javascript:parent.hit=6" data-mce-html="%3Cscript%3Ewindow.hit=6%3C/script%3E"><iframe src="javascript:parent.hit=6"></iframe></span>', '<video src=x onerror="window.hit=7"><source onerror="window.hit=7"></video>', '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=window.hit=8&gt;">', '<h2 onclick="window.hit=9" onpointerenter="window.hit=9">x</h2><script>window.hit=9</script>'];
const root = fileURLToPath(new URL('..', import.meta.url));
const electron = process.env.ELECTRON ?? join(root, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const hub = createFakeHub(), base = await hub.listen(), port = 9800 + Math.floor(Math.random() * 100);
const app = spawn(electron, ['--no-sandbox', `--remote-debugging-port=${port}`, '.'], { cwd: join(root, 'desktop'), env: { ...process.env, MHF_PROFILE: mkdtempSync(join(tmpdir(), 'mhf-editor-')), HF_ENDPOINT: base }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function connect(match) {
  let t;
  for (let i = 0; i < 80 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => ['page', 'iframe'].includes(x.type) && x.url.includes(match)); } catch { /* not up yet */ } if (!t) await sleep(300); }
  if (!t) throw new Error(`No page at ${match}`);
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let n = 0; const wait = new Map(), said = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Log.entryAdded') said.push(m.params.entry.text); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Runtime.enable'); await send('Log.enable');
  return { send, said, js: async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true, allowUnsafeEvalBlockedByCSP: false }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'failed'); return r.result.result.value; } };
}
const bad = [], want = (what, ok) => { console.log(`${ok ? 'ok ' : 'NOT'} ${what}`); if (!ok) bad.push(what); };
try {
  const page = await connect('app://ui'); await sleep(1500);
  await page.js(`(()=>{const k='material-hugging-face.settings.v1';localStorage.setItem(k,JSON.stringify({...JSON.parse(localStorage.getItem(k)||'{}'),onboarded:true,tourDone:true}));location.hash='#/';location.reload()})()`); await sleep(2500);
  await page.js(`(()=>{const r=document.createElement('rich-text');r.label='Try';r.id='try';document.body.append(r)})()`);
  const box = await connect('app://editor');
  for (let i = 0; i < 40 && !(await box.js(`!!document.querySelector('.tox-tbtn')`)); i++) await sleep(250);
  await sleep(800);
  want('the frame has no bridge to the computer', await box.js(`typeof materialHuggingFace === 'undefined' && typeof require === 'undefined'`));
  want('the frame reaches no server', await box.js(`fetch('${base}/api/models').then(()=>false,()=>true)`));
  want('the frame cannot read the app', await box.js(`(()=>{try{parent.document.title;return false}catch{return true}})()`));
  want('the frame runs no text as a program', await box.js(`(()=>{try{new Function('1')();return false}catch{return true}})()`));
  const paste = async () => { await box.js(`document.getElementById('text').focus()`); await box.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2, commands: ['paste'] }); await box.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', modifiers: 2 }); await sleep(350); };
  const copy = (h) => page.js(`window.focus();navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([${JSON.stringify(h)}],{type:'text/html'})})]).then(()=>true,()=>false)`);
  // The system's clipboard cleans HTML that a page puts there, so the attacks go in raw, with a paste event.
  const give = (h) => box.js(`(()=>{const b=document.getElementById('text');b.focus();const d=new DataTransfer();d.setData('text/html',${JSON.stringify(h)});b.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})()`).then(() => sleep(300));
  const inside = () => box.js(`document.getElementById('text').innerHTML`), value = () => page.js(`document.getElementById('try').value`);
  await give('<p>First <i>words</i></p>');
  want(`a paste event gets in (${await inside()}, ${JSON.stringify(await value())})`, await value() === 'First *words*');
  await page.js(`document.getElementById('try').value=''`); await sleep(300);
  await page.send('Page.bringToFront');
  const copied = await copy('<h2 style="color:red">From a page</h2><p>Good <b>words</b> <a href="https://ok.example/a_b">here</a></p>'); await paste();
  if (!copied) console.log('the clipboard could not be filled');
  const got = await page.js(`document.getElementById('try').value`);
  want(`an ordinary paste comes out as Markdown (${JSON.stringify(got)}, ${await inside()})`, got === '## From a page\n\nGood **words** [here](https://ok.example/a_b)');
  await page.js(`document.getElementById('try').value='- one\\n- two'`); await sleep(300); await box.js(`(()=>{const l=document.querySelectorAll('#text li')[1],s=getSelection();s.selectAllChildren(l);s.collapseToEnd()})()`); await give('<p>and <b>more</b></p><p>next</p>');
  want(`a paste into a list keeps all of it (${JSON.stringify(await value())})`, /two/.test(await value()) && /\*\*more\*\*/.test(await value()) && /next/.test(await value()));
  for (const [i, a] of ATTACKS.entries()) {
    await give(a);
    await page.js(`document.querySelector('#try iframe').contentWindow.postMessage({t:'set',html:${JSON.stringify(a)}},'app://editor')`); await sleep(300);
    want(`attack ${i + 1} does nothing`, await box.js(`window.hit === undefined`) && await page.js(`window.hit === undefined`));
    const left = await box.js(`(()=>{const b=document.getElementById('text');return [...b.querySelectorAll('*')].some(e=>e.matches('script,svg,math,object,embed,iframe,video,style')||[...e.attributes].some(a=>/^on/.test(a.name)||/javascript:/i.test(a.value)))})()`);
    want(`attack ${i + 1} leaves nothing behind`, !left);
  }
} catch (e) { bad.push(e.message); console.log('NOT', e.message); }
app.kill(); await sleep(400);
if (bad.length) { console.error(`${bad.length} faults`); process.exit(1); }
console.log('The editor held.'); process.exit(0);
