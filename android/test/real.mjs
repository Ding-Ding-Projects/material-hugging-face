// The app against the real web app of remote/, not a stand-in: its page, its certificate, its sign-in and its alerts.
// Only the computers behind it are made up. node test/real.mjs <folder with the APKs> <folder for pictures>
import { spawn } from 'node:child_process';
import { APP, back, control, does, end, enter, hide, install, is, must, picture, press, ready, screen, scrollTo, sh, shade, sleep, start, type, until, wait } from './hands.mjs';

const server = spawn(process.execPath, [new URL('./real-server.mjs', import.meta.url).pathname], { stdio: 'inherit' });
process.on('exit', () => server.kill());
await until('the web app did not start', () => control('/seen').catch(() => false), 30);
const api = ready();
const LINK = 'https://10.0.2.2:8788';
const tap = (n) => sh(`input tap ${n.x} ${n.y}`);
const fields = (n) => until(`fewer than ${n} fields`, () => { const f = screen().filter((x) => /EditText/.test(x.cls)); return f.length >= n && f; });
// The bar at the bottom and the button under its heading: of several with this name, the lowest one.
const low = async (what) => { await wait(what, 40); tap(screen().filter(is(what)).sort((a, b) => b.y - a.y)[0]); await sleep(700); };
const job = async (title) => (await control('/seen')).jobs.find((j) => j.title === title);

await does('installs and opens', async () => { const r = install('one.apk'); must(/Success/.test(r), r); start(); await wait('Connect'); });
await does('shows the same code as the desktop app shows', async () => {
  await enter(LINK); await wait('Same code?');
  const { code } = await control('/seen');
  await wait(new RegExp(code.map((p) => [...p].join(' ')).join(', '))); picture('compare');
  return code.join(' ');
});
await does('opens the real page', async () => { await press('It is the same'); await until('no page', async () => screen().some(is('Welcome back')) || (screen().some(is('Go on anyway')) && (picture('old-web-view'), await press('Go on anyway'), true)), 60); await wait('Welcome back', 60); await sleep(1500); picture('sign-in'); });
await does('signs in with the username and password', async () => {
  tap((await fields(2))[0]); await sleep(600); await type('Owner');
  tap((await fields(2))[1]); await sleep(600); await type('warm-dumplings-at-noon'); picture('keyboard'); await hide();
  await low(/^Sign in$/); await wait('Your computers', 40); await sleep(1500); picture('computers');
  return `known there as "${(await control('/seen')).devices.at(-1)}"`;
});
await does('the page offers the menu of the phone', async () => { await press(/Your account/); await press(/This phone/); await wait('Search this menu'); picture('phone-menu'); await back(); });
await does('a chat with the computer', async () => {
  await low(/Chat$/); await wait('Dim sum menu in French'); picture('chats'); await press(/New chat/); await sleep(1500);
  tap((await fields(1)).at(-1)); await sleep(700); await type('hello from the phone'); picture('chat-keyboard'); await sleep(300);
  await press(/^Send$/); await hide();
  await wait(/You said: hello from the phone/, 40); await sleep(2500); picture('chat');
  const { chats } = await control('/seen'); must(chats.some((c) => /You said: hello from the phone/.test(c.last)), 'the computer got no message');
});
await does('alerts switched on bring what already waits', async () => {
  if (api >= 33) sh(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
  if (!screen().some(is(/Your account/))) await back();
  await press(/Your account/); await press(/This phone/); await press('Alerts'); await press('Alerts from 10.0.2.2');
  sh('input keyevent KEYCODE_HOME');
  await until('no notice', () => /npm test -- --run src\/menu/.test(shade()), 40);
  sh('cmd statusbar expand-notifications'); await sleep(1500); picture('notice');
});
await does('the notice opens that job, and a yes there reaches the coding agent', async () => {
  tap(await wait(/npm test -- --run src/)); await wait(/May Codex run this/, 60); await sleep(1000); picture('approval');
  tap(await scrollTo(/^Yes, once$/)); await until('no answer', async () => (await job('French menu page')).choice === 'once');
  // The old gaming PC, one of the made-up computers, waits with the same question. Its own notice has to stay.
  await until('the notice of the answered question stayed', () => !shade().split('\n==\n').some((n) => /npm test -- --run src\/menu/.test(n) && /Studio PC/.test(n)));
  await sleep(1500); picture('approved');
});
await does('a new question arrives while the app is closed', async () => {
  sh('input keyevent KEYCODE_HOME'); await sleep(2500);
  await control(`/ask?text=${encodeURIComponent('Tidy the steamers')}`);
  await until('no notice', () => /npm test(?! --)/.test(shade()), 40);
  sh('cmd statusbar expand-notifications'); await sleep(1500); picture('notice-closed'); tap(await wait(/(^|\n)npm test$/)); // the old gaming PC's longer line is there too
  await wait(/May Codex run this/, 60);
});
await does('no reaches it too', async () => { tap(await scrollTo(/^No$/)); await until('no answer', async () => (await job('Tidy the steamers')).choice === 'no'); });
await does('stops a job', async () => { tap(await wait(/^Stop$/)); await sleep(1500); if (screen().some(is(/^Stop it$/))) await press(/^Stop it$/); await until('it goes on', async () => (await job('Tidy the steamers')).state === 'idle'); picture('stopped'); });
await does('models and settings', async () => { await low(/Models$/); await wait(/gemma-3-4b/); picture('models'); await low(/Settings$/); await wait(/Signed in/); picture('settings'); });
await does('the app\'s look reaches the page', async () => {
  await press(/Your account/); await press(/This phone/); await press('Look'); tap(await scrollTo('Plain mode')); await sleep(800); await back(); await sleep(1500); picture('plain');
});
await does('still signed in after being ended', async () => { sh('input keyevent KEYCODE_HOME'); await sleep(2500); sh(`am force-stop ${APP}`); start(); await wait(/Your account/, 60); });
await does('signs out', async () => { await press(/Your account/); await press(/Sign out/); await wait(/Use the username and password/, 40); picture('signed-out'); });
await does('never crashed', () => { const c = sh('logcat -d -b crash'); must(!c.includes(APP), c.slice(0, 3000)); });
server.kill();
end(api);
