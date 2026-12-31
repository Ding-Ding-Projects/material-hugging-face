// The hands and eyes of the emulator tests: they see the screen through Android's own accessibility dump and press
// where a finger would. Used as: node test/<which>.mjs <folder with the APKs> <folder for pictures> [quick]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const [apks, out, mode] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
export const APP = 'io.github.dingdingprojects.hfphone';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 64e6, timeout: 90_000, stdio: ['ignore', 'pipe', 'pipe'] });
export const sh = (line) => adb('shell', line);
export const control = async (path) => (await fetch(`http://127.0.0.1:8444${path}`)).json();
export const results = [];
let number = 0, wrong = 0;

export const picture = (name) => { try { writeFileSync(join(out, `${String(++number).padStart(2, '0')}-${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 })); } catch {} };
export const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export const screen = () => {
  for (let i = 0; i < 4; i++) {
    try {
      if (!/dumped/.test(sh('uiautomator dump /sdcard/u.xml 2>&1'))) continue;
      return [...sh('cat /sdcard/u.xml').matchAll(/<node ([^>]*?)\/?>/g)].map(([, a]) => {
        const at = Object.fromEntries([...a.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, decode(v)]));
        const [x1, y1, x2, y2] = at.bounds.match(/\d+/g).map(Number);
        return { text: at.text, name: at['content-desc'], hint: at.hint || '', cls: at.class, on: at.checked === 'true', x: (x1 + x2) >> 1, y: (y1 + y2) >> 1, box: [x1, y1, x2, y2], area: (x2 - x1) * (y2 - y1) };
      }).filter((n) => n.area > 0);
    } catch {}
  }
  return [];
};
export const is = (what) => (n) => what instanceof RegExp ? what.test(n.text) || what.test(n.name) || what.test(n.hint) : n.text === what || n.name === what;
export const wait = async (what, seconds = 25) => {
  const until = Date.now() + seconds * 1000;
  let last = [];
  while (Date.now() < until) {
    last = screen();
    // The smallest one that fits is the thing itself and not the box around it.
    if (last.some((n) => /isn't responding/.test(n.text)) && last.some((n) => n.text === 'Wait')) { const w = last.find((n) => n.text === 'Wait'); sh(`input tap ${w.x} ${w.y}`); await sleep(1500); continue; }
    const hit = last.filter(is(what)).sort((a, b) => a.area - b.area)[0];
    if (hit) return hit;
    await sleep(300);
  }
  throw new Error(`"${what}" did not show. On the screen: ${last.map((n) => n.text || n.name).filter(Boolean).slice(0, 40).join(' | ')}`);
};
export const gone = async (what, seconds = 15) => { const until = Date.now() + seconds * 1000; while (Date.now() < until) { if (!screen().some(is(what))) return; await sleep(300); } throw new Error(`"${what}" is still there`); };
export const press = async (what, seconds) => { const n = await wait(what, seconds); sh(`input tap ${n.x} ${n.y}`); await sleep(500); return n; };
export const scrollTo = async (what) => { for (let i = 0; i < 7; i++) { const n = screen().find(is(what)); if (n) return n; sh('input swipe 540 1700 540 900 300'); await sleep(500); } throw new Error(`"${what}" was not found by scrolling`); };
export const type = async (text) => { sh(`input text '${text.replace(/ /g, '%s').replace(/'/g, `'\\''`)}'`); await sleep(400); };
/** Empties the field that has the cursor, and looks whether it really is empty: a slow phone can lose a key. */
export const empty = async () => {
  for (let i = 0; i < 4; i++) {
    const f = screen().filter((n) => /EditText/.test(n.cls)); if (i && f.length === 1 && !f[0].text) return;
    sh('input keycombination KEYCODE_CTRL_LEFT KEYCODE_A >/dev/null 2>&1 && input keyevent KEYCODE_DEL || true'); await sleep(250);
    if (i || Number(sh('getprop ro.build.version.sdk')) < 31) { sh('input keyevent KEYCODE_MOVE_END'); sh(`input keyevent ${'KEYCODE_DEL '.repeat(60)}`); }
    await sleep(250);
  }
};
export const back = async () => { sh('input keyevent KEYCODE_BACK'); await sleep(600); };
// Closes the keyboard, and does nothing when there is none, because back would then leave the screen.
export const hide = async () => { if (/mInputShown=true/.test(sh('dumpsys input_method | grep mInputShown || true'))) await back(); };
export const must = (yes, what) => { if (!yes) throw new Error(what); };
export const until = async (what, test, seconds = 20) => { const end = Date.now() + seconds * 1000; for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error(what); await sleep(400); } };
export const does = async (name, run) => {
  // Five faults in a row mean that the app is stuck somewhere, and the rest would only wait for nothing.
  if (wrong >= 5) { results.push({ name, ok: false, more: 'not reached' }); console.log(`FAIL  ${name}: not reached`); return; }
  const from = Date.now();
  try { const more = await run(); wrong = 0; results.push({ name, ok: true, more }); console.log(`ok    ${name}${more ? `: ${more}` : ''} (${((Date.now() - from) / 1000).toFixed(1)} s)`); } catch (e) {
    wrong++; results.push({ name, ok: false, more: e.message });
    console.log(`FAIL  ${name}: ${e.message}`);
    picture('fault-' + name.replace(/\W+/g, '-').slice(0, 40));
    try { const l = sh(`logcat -d -t 600 | grep -E 'hfphone|AndroidRuntime|FATAL|chromium|DownloadManager|MediaProvider' | grep -vE 'ViewRootImpl|InputMethod|ActivityTaskManager|WindowManager' | tail -8 || true`).trim(); if (l) console.log(l.replace(/^/gm, '      | ')); } catch {}
    // The next step begins with a clean screen, so that one fault does not become ten.
    try { sh(`am force-stop ${APP}`); start(); await sleep(4000); } catch {}
  }
};
export const install = (file, ...more) => { try { return adb('install', ...more, join(apks, file)).trim(); } catch (e) { return `${e.stdout || ''}${e.stderr || ''}`.trim(); } };
export const start = () => sh(`am start -W -n ${APP}/.MainActivity`);
export const notes = () => sh('dumpsys notification --noredact');
/** Only what hangs in the shade right now: the phone's dump also remembers older notices, so newer Androids are asked for each one that is there. */
export const shade = () => {
  const keys = Number(sh('getprop ro.build.version.sdk')) >= 30 ? sh('cmd notification list').split('\n').map((k) => k.trim()).filter((k) => k.includes(`|${APP}|`)) : [];
  return keys.length ? keys.map((k) => sh(`cmd notification get '${k}'`)).join('\n\n==\n\n') : (notes().split(/Notification List:?/)[1] ?? '').split(/\n {2}\S/)[0];
};
export const field = (what) => (n) => /EditText/.test(n.cls) && (!what || is(what)(n));
/** A field of the page: by its name where this Android tells it, otherwise the lowest one. */
export const box = (what) => until(`no field "${what}"`, () => { const f = screen().filter((n) => /EditText/.test(n.cls)); return f.find(is(what)) || f.sort((a, b) => b.y - a.y)[0]; });
export const enter = async (link) => { const f = await until('no field for the link', () => screen().find(field())); sh(`input tap ${f.x} ${f.y}`); await sleep(600); await empty(); await type(link); await hide(); await press('Connect'); };

/** Wakes the phone and takes the movements away, so that every picture shows a finished screen. */
export const ready = () => {
  for (const s of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${s} 0`);
  sh('settings put secure show_ime_with_hard_keyboard 1');
  // A slow machine makes Android ask about its own parts ("System UI isn't responding"). That says nothing about the app.
  sh('settings put global hide_error_dialogs 1');
  sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
  console.log(`Android ${sh('getprop ro.build.version.release').trim()}, WebView ${(/versionName=(\S+)/.exec(sh('dumpsys package com.android.webview com.google.android.webview')) || [])[1]}`);
  return Number(sh('getprop ro.build.version.sdk'));
};
/** Writes the results down and ends, with a fault when anything failed. */
export const end = (api) => {
  writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 1));
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length} of ${results.length} passed on Android API ${api}.`);
  process.exit(bad.length ? 1 : 0);
};
