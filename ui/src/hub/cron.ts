// The clock of a schedule: five fields into the next times it runs, and plain choices into the five
// fields. Hugging Face runs schedules by UTC, so every time here is worked out in UTC.
export const NAMED: Record<string, string> = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@hourly': '0 * * * *' };
const RANGE: [number, number][] = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];

function field(text: string, i: number): Set<number> | undefined {
  const [low, top] = RANGE[i], out = new Set<number>();
  for (const part of text.split(',')) {
    const m = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part);
    if (!m || (m[1] === '*' && m[2])) return undefined;
    const from = m[1] === '*' ? low : Number(m[1]), to = m[2] ? Number(m[2]) : m[1] === '*' || m[3] ? top : from, step = m[3] ? Number(m[3]) : 1;
    if (from < low || to > top || from > to || step < 1) return undefined;
    for (let n = from; n <= to; n += step) out.add(i === 4 ? n % 7 : n);
  }
  return out;
}
/** The next times after `from`, or nothing when the five fields cannot be read or never fit a day. */
export function nextRuns(text: string, count = 3, from = Date.now()): number[] | undefined {
  const parts = (NAMED[text.trim()] ?? text).trim().split(/\s+/);
  if (parts.length !== 5) return undefined;
  const f = parts.map(field);
  if (f.some((x) => !x)) return undefined;
  const [min, hour, day, month, week] = f as Set<number>[], anyDay = parts[2].startsWith('*'), anyWeek = parts[4].startsWith('*');
  const out: number[] = [], d = new Date(from); d.setUTCSeconds(0, 0); d.setUTCMinutes(d.getUTCMinutes() + 1);
  const end = from + 5 * 366 * 86_400_000;
  while (out.length < count && d.getTime() < end) {
    const dayOk = day.has(d.getUTCDate()), weekOk = week.has(d.getUTCDay());
    // With both days given, either one is enough. That is how these five fields have always worked.
    if (!month.has(d.getUTCMonth() + 1) || !(anyDay || anyWeek ? dayOk && weekOk : dayOk || weekOk)) { d.setUTCHours(24, 0, 0, 0); continue; }
    if (!hour.has(d.getUTCHours())) { d.setUTCMinutes(60, 0, 0); continue; }
    if (!min.has(d.getUTCMinutes())) { d.setUTCMinutes(d.getUTCMinutes() + 1); continue; }
    out.push(d.getTime()); d.setUTCMinutes(d.getUTCMinutes() + 1);
  }
  return out;
}
export type Every = 'hour' | 'day' | 'week' | 'month';
/** How many minutes a zone is behind UTC now. The zone is the one the app shows times in. */
export function behind(zone: string, at = Date.now()): number {
  if (zone === 'device') return new Date(at).getTimezoneOffset();
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Math.floor((at - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)) / 60_000);
}
/** Plain choices, in the time the app shows, into five fields in UTC. */
export function fromPlain(every: Every, time: string, day: number, offset: number): string {
  const [h, m] = time.split(':').map(Number), total = (h || 0) * 60 + (m || 0) + offset, shift = Math.floor(total / 1440), at = ((total % 1440) + 1440) % 1440, mm = at % 60, hh = Math.floor(at / 60);
  if (every === 'hour') return `${mm} * * * *`;
  if (every === 'day') return `${mm} ${hh} * * *`;
  if (every === 'week') return `${mm} ${hh} * * ${(day + shift + 7) % 7}`;
  // A month's last or first day can fall into another month in UTC, so the day is kept inside it.
  return `${mm} ${hh} ${Math.min(28, Math.max(1, day + shift))} * *`;
}
