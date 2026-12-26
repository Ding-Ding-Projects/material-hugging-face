// The window of one handed-over download. It shows what the main process says and asks it to act.
(async () => {
  const $ = (id) => document.getElementById(id);
  const T = {
    en: { start: 'Start download?', going: 'Downloading', done: 'Download complete', failed: 'The download stopped', from: 'From', to: 'To', size: 'Size', files: (n) => `${n} files`, free: (s) => `${s} free`, version: 'Version', yes: 'Start download', no: 'Cancel', pause: 'Pause', resume: 'Go on', drop: 'Stop and forget', open: 'Open the folder', close: 'Close', hide: 'Hide', of: (a, b) => `${a} of ${b}`, left: (t) => `about ${t} left`, waiting: 'Waiting', paused: 'Paused', checking: 'Checking the files', looking: 'Looking it up', again: 'Try again' },
    yue: { start: '開始下載？', going: '下載緊', done: '下載完成', failed: '下載停咗', from: '來源', to: '放去', size: '大細', files: (n) => `${n} 個檔`, free: (s) => `仲有 ${s} 空位`, version: '版本', yes: '開始下載', no: '取消', pause: '暫停', resume: '繼續', drop: '停低唔要', open: '開資料夾', close: '關閉', hide: '收埋', of: (a, b) => `${a} / ${b}`, left: (t) => `大約仲要 ${t}`, waiting: '等緊', paused: '暫停咗', checking: '核對緊檔案', looking: '查緊', again: '再試' },
  };
  let t = T.en;
  const size = (n) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1000 && i < 4) { n /= 1000; i++; } return `${i && n < 10 ? n.toFixed(1) : Math.round(n)} ${u[i]}`; };
  const time = (s) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
  const say = (title) => { $('title').textContent = title; document.title = title; };
  const buttons = (...list) => { const had = document.activeElement?.dataset?.what; $('actions').replaceChildren(...list.map(([label, what, kind, fn]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = kind; b.dataset.what = what; b.onclick = fn ?? (() => handoff.do(what)); return b; })); (had && $('actions').querySelector(`[data-what="${had}"]`))?.focus(); };

  say(t.looking);
  const ask = await handoff.ask();
  if (!ask) return;
  if (ask.words === 'yue') { t = T.yue; document.documentElement.lang = 'zh-HK'; }
  $('name').textContent = ask.path ? ask.path.split('/').pop() : ask.repo;
  const facts = [[t.from, `${ask.host}/${ask.repo}${ask.path ? `, ${ask.path}` : ''}`], ...(ask.revision === 'main' ? [] : [[t.version, ask.revision]]), ...(ask.total === undefined ? [] : [[t.size, `${size(ask.total)}${ask.files > 1 ? `, ${t.files(ask.files)}` : ''}`]]), [t.to, `${ask.folder}${ask.free === null ? '' : ` (${t.free(size(ask.free))})`}`]];
  $('facts').append(...facts.flatMap(([a, b]) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = a; dd.textContent = b; return [dt, dd]; }));
  say(t.start);
  const start = async (e) => { e.target.disabled = true; const r = await handoff.start(); if (!r.ok) { $('error').textContent = r.error; e.target.disabled = false; } };
  if (ask.error) { $('error').textContent = ask.error; buttons([t.close, 'close', 'main']); } else buttons([t.no, 'close', ''], [t.yes, 'start', 'main', start]);
  $('actions').lastElementChild.focus();
  addEventListener('keydown', (e) => { if (e.key === 'Escape') handoff.do('close'); });

  let state = '';
  handoff.onDownload((d) => {
    $('going').hidden = false;
    $('bar').max = d.total || 1; $('bar').value = d.done;
    $('error').textContent = d.state === 'failed' ? d.error ?? '' : '';
    const word = { waiting: t.waiting, paused: t.paused, checking: t.checking }[d.state];
    $('rate').textContent = [t.of(size(d.done), size(d.total)), word, d.state === 'running' && d.speed ? `${size(d.speed)}/s, ${t.left(time((d.total - d.done) / d.speed))}` : ''].filter(Boolean).join(', ');
    if (d.state === state) return;
    state = d.state;
    say(state === 'done' ? t.done : state === 'failed' ? t.failed : t.going);
    if (state === 'done') buttons([t.open, 'open', 'tone'], [t.close, 'close', 'main']);
    else if (state === 'failed') buttons([t.drop, 'cancel', ''], [t.again, 'resume', 'main']);
    else buttons([t.drop, 'cancel', ''], [t.hide, 'close', ''], state === 'paused' ? [t.resume, 'resume', 'main'] : [t.pause, 'pause', 'tone']);
  });
})();
