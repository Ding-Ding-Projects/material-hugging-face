// What a phone wants to hear about while the page is closed: a question that waits, a job that
// ended, a download that is ready. The phone reads it with a key of its own that is good for this
// and for nothing else, so a key that got out can answer nothing and start nothing.
const KEEP = 50, HOUR = 3_600_000, KINDS = ['ask', 'done', 'failed', 'download'];
const clean = (t, n) => String(t ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, n);

export function createAlerts({ now = Date.now } = {}) {
  let seq = now(), kept = []; const ears = new Set(), open = new Map(); // open: which question of which computer has which alert
  const tell = (event, value) => { for (const e of ears) e(event, value); };
  const add = (computer, a) => { if (!KINDS.includes(a.kind)) return; const v = { id: ++seq, at: now(), kind: a.kind, computer: clean(computer, 60), tool: clean(a.tool, 40), title: clean(a.title, 120), text: clean(a.text, 300), to: /^#\/[\w%./-]{1,200}$/.test(a.to) ? a.to : '#/now' }; kept = [...kept.filter((x) => x.at > now() - HOUR), v].slice(-KEEP); tell('alert', v); return v.id; };
  return {
    add,
    /** The questions a computer waits with right now. New ones become alerts, and answered ones are taken back. */
    asking(id, computer, list) {
      const was = open.get(id) ?? new Map(), is = new Map();
      for (const a of (Array.isArray(list) ? list : []).slice(0, 50)) { const k = `${a?.id} ${a?.item ?? ''} ${a?.text}`; is.set(k, was.get(k) ?? add(computer, { kind: 'ask', tool: a.tool, title: a.title ?? '', text: a.text, to: `#/agents/${encodeURIComponent(String(a.id))}` })); }
      for (const [k, alert] of was) if (!is.has(k)) { kept = kept.filter((x) => x.id !== alert); tell('gone', { id: alert }); }
      open.set(id, is);
    },
    /** One phone listens. What it missed comes first. */
    listen(res, after) {
      const say = (event, v) => { if (res.writableLength > 1e6) res.destroy(); else res.write(`event: ${event}\n${event === 'alert' ? `id: ${v.id}\n` : ''}data: ${JSON.stringify(v)}\n\n`); };
      res.write(': here\n\n'); for (const v of kept) if (v.at > now() - HOUR && v.id > after) say('alert', v);
      ears.add(say); const beat = setInterval(() => res.write(': still here\n\n'), 25_000); beat.unref?.(); res.on('close', () => { clearInterval(beat); ears.delete(say); });
    },
  };
}
