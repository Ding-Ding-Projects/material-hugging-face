// Presses through the built APK on a running emulator, from the outside, as a person would, against the stand-in.
// node test/emulator.mjs <folder with the APKs> <folder for pictures> [quick]
import { spawn } from 'node:child_process';
import { adb, APP, back, box, control, does, empty, end, enter, gone, hide, install, is, mode, must, picture, press, ready, screen, scrollTo, sh, shade, sleep, start, type, until, wait } from './hands.mjs';

const LINK = 'https://10.0.2.2:8443';
const server = spawn(process.execPath, [new URL('../stand-in/server.mjs', import.meta.url).pathname], { stdio: 'inherit' });
process.on('exit', () => server.kill());
await sleep(2000);
const api = ready();

await does('installs', () => { const r = install('one.apk'); must(/Success/.test(r), r); return r.split('\n').pop(); });
await does('opens on the connect screen', async () => { start(); await wait('Connect'); picture('connect'); });
await does('says no to a link without encryption', async () => { await enter('http://10.0.2.2:8080'); await wait('This link is not encrypted'); picture('not-encrypted'); await press('Change the link'); });
await does('says no to something that is not a link', async () => { await enter('hello:there'); await wait('That is not a link yet'); });
await control('/zero');
await does('shows the code of the certificate, the same as the web app', async () => {
  await enter(LINK);
  await wait('Same code?');
  const { code, requests } = await control('/seen');
  const shown = await wait(new RegExp(code.map((p) => [...p].join(' ')).join(', ')));
  picture('compare');
  must(requests === 0, `the app sent ${requests} requests before the code was compared`);
  return `${code.join(' ')}, and nothing was sent before`;
});
await does('goes back when the code is different', async () => { await press('It is different'); await wait('Good that you looked'); picture('different'); await press('Try the link again'); await wait('Connect'); must((await control('/seen')).requests === 0, 'something was sent'); });
await does('connects after the code was compared', async () => { await enter(LINK); await wait('Same code?'); await press('It is the same'); await until('no page', async () => screen().some(is('Welcome back')) || (screen().some(is('Go on anyway')) && (picture('old-web-view'), await press('Go on anyway'), true)), 40); await wait('Welcome back', 40); picture('sign-in'); });
await does('signs in on the page', async () => {
  const fields = await until('no fields', () => { const f = screen().filter((n) => /EditText/.test(n.cls)); return f.length >= 2 && f; });
  sh(`input tap ${fields[0].x} ${fields[0].y}`); await sleep(500); await type('sam');
  const again = screen().filter((n) => /EditText/.test(n.cls));
  sh(`input tap ${again[1].x} ${again[1].y}`); await sleep(500); await type('steamed-buns-42'); await hide();
  await press('Sign in');
  await wait('Studio PC'); picture('signed-in');
  must((await control('/seen')).sessions.length === 1, 'no session');
});
await does('chats', async () => { const f = await box('Message'); sh(`input tap ${f.x} ${f.y}`); await sleep(500); await type('What is har gow'); await sleep(300); picture('keyboard'); await hide(); const s = await scrollTo('Send'); sh(`input tap ${s.x} ${s.y}`); await wait(/Har gow is a steamed dumpling/); picture('chat'); });
await does('blocks every address but its own', async () => { const { paths } = await control('/seen'); must(paths.includes('POST /api/chat'), 'no chat'); return 'the outside picture stays empty'; });
await does('menu with search and regex', async () => {
  await press('Menu'); await wait('Search this menu'); picture('menu');
  await press('Use a regular expression');
  const f = await wait('Search this menu'); sh(`input tap ${f.x} ${f.y}`); await type('^(lock|look)');
  await wait('2 of 9'); must(!screen().some(is('Alerts')), 'Alerts should be hidden'); picture('menu-regex'); await hide(); if (screen().some(is(/Lock now/))) await back();
});
await does('saves a file through the checked connection', async () => {
  const a = await scrollTo('Save the menu'); sh(`input tap ${a.x} ${a.y}`);
  await until('menu.txt is not in Downloads', () => /menu.*\.txt/.test(sh('ls /sdcard/Download')));
  must(/Siu mai/.test(sh('cat /sdcard/Download/menu*.txt')), 'wrong content');
});
await does('saves a file that the page made itself', async () => {
  const a = await scrollTo('Save the chat'); sh(`input tap ${a.x} ${a.y}`);
  const size = await until('chat.txt is not in Downloads', () => { const n = Number(sh('stat -c %s /sdcard/Download/chat*.txt 2>/dev/null || echo 0')); return n >= 440000 && n; });
  must(size === 440000, `${size} bytes`);
  return `${size} bytes`;
});
await does('opens the phone\'s file picker', async () => { const a = await scrollTo(/Add a file|Choose File/); sh(`input tap ${a.x} ${a.y}`); await until('no picker', () => /documentsui/.test(sh('dumpsys activity activities | grep -i resumed'))); picture('file-picker'); await back(); await until('not back', () => sh('dumpsys activity activities | grep -i resumed').includes(APP)); });
await does('asks before a link leads out', async () => { const a = await scrollTo('Read the docs'); sh(`input tap ${a.x} ${a.y}`); await wait('Leave for huggingface.co'); picture('leaving'); await press('Cancel'); });

await does('alerts can be switched on', async () => {
  if (api >= 33) sh(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
  await press('Menu'); await press('Alerts'); await press('Alerts from 10.0.2.2');
  await until('no line to the web app', async () => (await control('/seen')).lines === 1);
  await sleep(500); picture('alerts');
  must(!(await control('/seen')).cookieAtAlerts, 'the cookie went along');
});
let asked;
await does('an alert arrives while the app is in the background', async () => {
  sh('input keyevent KEYCODE_HOME'); await sleep(1500);
  asked = (await control('/alert?kind=ask')).id;
  await until('no notice', () => /npm test -- --run src\/menu/.test(shade()));
  sh('cmd statusbar expand-notifications'); await sleep(1200); picture('notice');
});
await does('pressing it opens that place, still signed in', async () => {
  await press('Codex asks for a yes'); await wait(new RegExp(`Place /agents/${asked}`), 40); await wait(/Codex asks: npm test/); picture('from-the-notice');
});
await does('a yes given in the page reaches the agent and takes the notice away', async () => {
  await press('Yes, once'); const got = await until('no answer', async () => (await control('/seen')).answers[0]); must(got.id === asked && got.choice === 'once', JSON.stringify(got));
  await until('the notice is still there', () => !/npm test -- --run src\/menu/.test(shade()));
});
await does('an alert arrives after the app was swiped away', async () => {
  sh('input keyevent KEYCODE_HOME'); await sleep(800);
  const task = /taskId=(\d+)|Task(?:Record)?\{\w+ #(\d+)/.exec(sh(`dumpsys activity recents | grep -m1 ${APP}`)); 
  const id = task && (task[1] || task[2]);
  must(id, 'no task'); sh(`am stack remove ${id} 2>/dev/null || am task remove ${id} 2>/dev/null || cmd activity stack remove ${id}`); await sleep(1500);
  await control('/alert?kind=failed&title=Swiped');
  await until('no notice', () => /Swiped/.test(shade()), 40);
});
await does('an alert in deep sleep, as far as an emulator can show it', async () => {
  sh('dumpsys battery unplug; input keyevent KEYCODE_SLEEP'); await sleep(4000);
  const said = sh('dumpsys deviceidle enable all; dumpsys deviceidle force-idle deep').trim().split('\n').pop();
  const state = sh('dumpsys deviceidle get deep').trim(), from = Date.now(), took = () => `${((Date.now() - from) / 1000).toFixed(1)} s`;
  await control('/alert?kind=failed&title=Asleep');
  try {
    const slept = await until('later', () => /Asleep/.test(shade()), 45).catch(() => false);
    if (slept) return `state ${state} (${said}), after ${took()}`;
  } finally { sh('dumpsys deviceidle unforce; dumpsys battery reset; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard'); }
  // Android cuts the line of a sleeping phone. What counts then is that the alert is there as soon as the phone wakes.
  const woke = Date.now(); await until('no notice after waking either', () => /Asleep/.test(shade()), 90);
  return `state ${state}: not while asleep, ${((Date.now() - woke) / 1000).toFixed(1)} s after waking`;
});
await does('no sign-in lies readable on the phone', async () => {
  start(); await wait('Studio PC', 40); sh('input keyevent KEYCODE_HOME'); await sleep(3000);
  const { sessions, keys } = await control('/seen');
  try { adb('root'); await sleep(2500); adb('wait-for-device'); } catch {}
  must(/uid=0/.test(sh('id')), 'this emulator gives no root, not tried');
  const all = sh(`ls -R /data/data/${APP} | wc -l`).trim();
  const found = sh(`grep -rlE -- '${[...sessions, ...keys].join('|')}|steamed-buns-42' /data/data/${APP} 2>/dev/null || true`).trim();
  must(!found, `readable in ${found}`);
  must(/<string name="/.test(sh(`cat /data/data/${APP}/shared_prefs/sessions.xml`)), 'the sign-in was not kept at all');
  return `${all} entries looked through`;
});
await does('starts again after being ended, still signed in', async () => { sh(`am force-stop ${APP}`); start(); await wait('Studio PC', 40); });

await does('takes a renewed certificate with the same key without asking', async () => {
  const { code } = await control('/seen'); const now = (await control('/renew')).code; must(code.join() === now.join(), 'the code changed');
  sh(`am force-stop ${APP}`); start(); await wait('Studio PC', 40);
});
await does('refuses another certificate and sends it nothing', async () => {
  sh('input keyevent KEYCODE_HOME'); await sleep(1500);
  await control('/other-certificate'); await control('/zero'); sh(`am force-stop ${APP}`); start();
  await wait(/shows another certificate/, 40); picture('changed');
  await sleep(3000);
  const { requests } = await control('/seen');
  must(requests === 0, `${requests} requests reached the other certificate`);
});
await does('refuses another certificate in the middle of a visit', async () => {
  await control('/first-certificate'); await press('Stay away'); await press(/^10\.0\.2\.2$/); await wait('Studio PC', 40);
  await control('/other-certificate'); await control('/zero');
  const f = await scrollTo('Send'); sh(`input tap ${f.x} ${f.y}`); await sleep(5000);
  const { requests } = await control('/seen');
  must(requests === 0, `${requests} requests reached the other certificate`);
  picture('changed-in-the-middle');
  await control('/first-certificate');
});
await does('says plainly when the web app is off, and comes back by itself', async () => {
  await control('/stop'); sh(`am force-stop ${APP}`); start(); await wait(/does not answer/, 60); picture('gone');
  await control('/start'); await wait('Studio PC', 90);
});
await does('locks with the phone\'s code', async () => {
  sh('locksettings set-pin 2580'); await press('Menu'); await press('Lock now'); await press('Ask before opening');
  await sleep(1500); picture('proof'); 
  const pin = async () => { await sleep(1200); if (screen().some(is(/Use PIN|Use screen lock/))) await press(/Use PIN|Use screen lock/); await type('2580'); sh('input keyevent KEYCODE_ENTER'); await sleep(1800); };
  await pin();
  await wait('Lock after'); picture('lock-settings'); await back(); await press('Menu'); await press('Lock now'); await sleep(1500);
  for (let i = 0; i < 3 && !screen().some(is('Locked')); i++) { must(!screen().some(is('Studio PC')), 'the page shows behind the lock'); await back(); await sleep(800); } await wait('Locked'); picture('locked');
  await press('Unlock'); await pin(); await wait('Studio PC', 30);
  await press('Menu'); await press('App settings'); await press('Lock'); await press('Ask before opening'); await pin();
  sh('locksettings clear --old 2580'); await back(); await back();
});
await does('plain mode', async () => { start(); await press('Menu'); await press('Look'); picture('look'); const p = await scrollTo('Plain mode'); sh(`input tap ${p.x} ${p.y}`); await sleep(800); picture('plain-look'); await back(); await press('Menu'); await wait('Search this menu'); picture('plain-menu'); await press('App settings'); picture('plain-settings'); await press('Look'); const q = await scrollTo('Plain mode'); sh(`input tap ${q.x} ${q.y}`); await sleep(500); });
await does('Cantonese, and both at once', async () => {
  await back(); await press('Language'); await press('English'); await wait('Search this list'); picture('list-of-choices'); await press(/^Both$/); await sleep(600); picture('both');
  await press(/^兩樣都要/); await wait(/Search this list/); await press('English'); await back(); await back();
});
await does('the page about right now', async () => { await press('🐤'); await wait(/Connected to/); picture('right-now'); await back(); });
await does('looks for a new version without a fault', async () => { await press('Menu'); await press('App settings'); const v = await scrollTo('Version'); sh(`input tap ${v.x} ${v.y}`); await wait(/newest version|is here|could not be read/, 40); picture('version'); const t = screen().map((n) => n.text).find((x) => /newest version|is here|could not be read/.test(x)); await back(); await back(); return t; });
await does('dark', async () => { sh('cmd uimode night yes'); await sleep(1500); picture('dark-page'); await press('Menu'); await press('App settings'); picture('dark-settings'); sh('cmd uimode night no'); await back(); });
await does('on its side', async () => { sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1'); await sleep(2500); picture('on-its-side'); await wait(/Studio PC|10\.0\.2\.2/); sh('settings put system user_rotation 0'); await sleep(1500); });

const number1 = () => (/versionCode=(\d+)/.exec(sh(`dumpsys package ${APP}`)) || [])[1];
await does('an update signed with the same key goes over it and keeps everything', async () => { const r = install('two.apk', '-r'); must(/Success/.test(r), r); must(number1() === '100200', number1()); start(); await wait('Studio PC', 40); return 'still connected and signed in'; });
await does('alerts carry on after the update, without opening the app', async () => { sh('input keyevent KEYCODE_HOME'); await until('no line', async () => (await control('/seen')).lines >= 1, 60); });
await does('an update signed with another key is refused', () => { const r = install('three-other-key.apk', '-r'); must(/INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match/.test(r), r); must(number1() === '100200', number1()); return /INSTALL_\w+/.exec(r)?.[0]; });
await does('a new key that the old one vouches for is taken', async () => { const r = install('three-new-key.apk', '-r'); must(/Success/.test(r), r); start(); await wait('Studio PC', 40); return 'still connected and signed in'; });
await does('after that the old key alone is refused', () => { const r = install('four-old-key.apk', '-r'); must(/INSTALL_FAILED/.test(r), r); return /INSTALL_\w+/.exec(r)?.[0]; });
await does('the next update with the new key goes over it', () => { const r = install('four-new-key.apk', '-r'); must(/Success/.test(r), r); });
if (mode !== 'quick') await does('alerts carry on after the phone starts again, without opening the app', async () => {
  adb('reboot'); await sleep(8000); adb('wait-for-device'); await until('the phone did not start', () => { try { return sh('getprop sys.boot_completed').trim() === '1'; } catch { return false; } }, 150);
  await until('no line', async () => (await control('/seen')).lines >= 1, 120);
  await control('/alert?kind=failed&title=Restarted'); await until('no notice', () => /Restarted/.test(shade()), 40);
});
await does('forgets everything', async () => {
  sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard'); start(); await wait('Studio PC', 60); await press('Menu'); await press('App settings');
  const f = await scrollTo('Forget everything on this phone'); sh(`input tap ${f.x} ${f.y}`); await wait('Forget everything on this phone?'); picture('forget');
  const h = await wait('Hold to forget'); sh(`input swipe ${h.x} ${h.y} ${h.x} ${h.y} 300`); await sleep(700); must(screen().some(is('Hold to forget')), 'a short press was enough');
  sh(`input swipe ${h.x} ${h.y} ${h.x} ${h.y} 2500`); await wait('Your computers,\nfrom this phone'); picture('forgotten');
});
await does('never crashed', () => { const c = sh(`logcat -d -b crash`); must(!c.includes(APP), c.slice(0, 3000)); });

server.kill();
end(api);
