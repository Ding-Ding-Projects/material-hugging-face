// The difference of two texts by lines, as a unified diff. Myers' way, with a plain fallback for
// texts so different that the exact answer would take long.
const lines = (s) => { if (!s) return []; const l = s.split('\n'), end = l.at(-1) === ''; if (end) l.pop(); return l.map((x, i) => (i === l.length - 1 && !end ? `${x}\n\\ No newline at end of file` : x)); };

/** Steps from a to b: [kind, line] with ' ', '-' and '+'. */
export function steps(a, b, most = 4000) {
  let head = 0; while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0; while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const x = a.slice(head, a.length - tail), y = b.slice(head, b.length - tail), n = x.length, m = y.length, mid = [];
  const plain = () => { for (const l of x) mid.push(['-', l]); for (const l of y) mid.push(['+', l]); };
  if (!n || !m) plain(); else {
    const max = Math.min(n + m, most), v = new Map([[1, 0]]), trail = []; let found = -1;
    for (let d = 0; d <= max && found < 0; d++) {
      trail.push(new Map(v));
      for (let k = -d; k <= d; k += 2) { let i = k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? v.get(k + 1) ?? 0 : (v.get(k - 1) ?? 0) + 1, j = i - k; while (i < n && j < m && x[i] === y[j]) { i++; j++; } v.set(k, i); if (i >= n && j >= m) { found = d; break; } }
      if (d > 1500 && trail.length * d > 2_000_000) break;
    }
    if (found < 0) plain(); else {
      let i = n, j = m; const back = [];
      for (let d = found; d > 0; d--) { const w = trail[d], k = i - j, down = k === -d || (k !== d && (w.get(k - 1) ?? -1) < (w.get(k + 1) ?? -1)), pk = down ? k + 1 : k - 1, pi = w.get(pk) ?? 0, pj = pi - pk; while (i > pi && j > pj && i > 0 && j > 0 && x[i - 1] === y[j - 1]) { back.push([' ', x[--i]]); j--; } if (down) back.push(['+', y[--j]]); else back.push(['-', x[--i]]); }
      while (i > 0 && j > 0) { back.push([' ', x[--i]]); j--; }
      mid.push(...back.reverse());
    }
  }
  return [...a.slice(0, head).map((l) => [' ', l]), ...mid, ...a.slice(a.length - tail).map((l) => [' ', l])];
}
/** A unified diff with a few lines around each change, and the count of lines that came and went. */
export function lineDiff(before, after, { from = 'a', to = 'b', around = 3, longest = 400_000 } = {}) {
  const s = steps(lines(before), lines(after)); let add = 0, del = 0; const hunks = []; let hunk, a = 0, b = 0, quiet = 0;
  s.forEach(([k, l], i) => {
    if (k !== ' ') { if (k === '+') add++; else del++; if (!hunk) { const pre = []; for (let j = i - 1; j >= 0 && pre.length < around && s[j][0] === ' '; j--) pre.unshift(s[j]); hunk = { a: a - pre.length, b: b - pre.length, out: pre.map(([, x]) => ` ${x}`), na: pre.length, nb: pre.length }; hunks.push(hunk); } quiet = 0; }
    if (hunk) { if (k === ' ' && ++quiet > around * 2) { hunk.out.length -= around; hunk.na -= around; hunk.nb -= around; hunk = undefined; } else { hunk.out.push(`${k}${l}`); if (k !== '+') hunk.na++; if (k !== '-') hunk.nb++; } }
    if (k !== '+') a++; if (k !== '-') b++;
  });
  if (hunk && quiet > around) { const cut = quiet - around; hunk.out.length -= cut; hunk.na -= cut; hunk.nb -= cut; }
  let text = hunks.length ? `--- ${from}\n+++ ${to}\n${hunks.map((h) => `@@ -${h.na ? h.a + 1 : h.a},${h.na} +${h.nb ? h.b + 1 : h.b},${h.nb} @@\n${h.out.join('\n')}\n`).join('')}` : '';
  const cut = text.length > longest; if (cut) text = `${text.slice(0, longest)}\n`;
  return { text, add, del, ...(cut ? { cut } : {}) };
}
