// What leaves this computer when a session is shared, and what stays.
import { describe, expect, it } from 'vitest';
import { clean } from '../src/hub/clean-trace';

const all = { secrets: true, names: true };
// Made up, and put together here so that no scanner takes them for real ones.
const key = (a: string, n: number) => a + 'aB3dE5gH7jK9mN1pQ2rS4tU6vW8xY0zA1bC3dE5'.repeat(2).slice(0, n);

describe('taking secrets out of a session', () => {
  it('finds tokens by their shape and values by the name beside them', () => {
    for (const s of [key('hf_', 34), key('gh' + 'p_', 36), key('sk-', 40), 'AKIA' + 'ABCDEFGHIJ234567', key('npm_', 36)]) {
      const r = clean(`run with ${s} now`, all); expect(r.text, s).toBe('run with [secret] now'); expect(r.secrets).toBe(1);
    }
    const j = clean(JSON.stringify({ out: 'PASSWORD=hunter22 and "api_key": "abcdef123456"', url: 'postgres://me:s3cret@db/x' }), all);
    expect(j.text).not.toMatch(/hunter22|abcdef123456|s3cret/); expect(() => JSON.parse(j.text)).not.toThrow(); expect(j.secrets).toBe(3);
    expect(clean('Authorization: Bearer abcdefghijklmnop1234', all).text).toContain('Bearer [secret]');
    const pem = clean('x -----BEGIN RSA PRIVATE' + ' KEY-----\nabc\n-----END RSA PRIVATE' + ' KEY----- y', all); expect(pem.text).toBe('x [secret] y');
  });
  it('leaves code that only speaks of secrets', () => {
    const code = 'const token = process.env.HF_TOKEN; password: string; api_key=os.environ["KEY"]; sha 3f786850e387550fdab836ed7e6dc881de23001b';
    expect(clean(code, all).text).toBe(code);
  });
  it('takes names, home folders and mail addresses out, also in escaped paths', () => {
    const r = clean(JSON.stringify({ a: 'C:\\Users\\jade\\code', b: '/home/jade/x /home/runner/y', c: 'mail jade.w@mail.net or x@users.noreply.github.com', d: 'Jade said jaded' }), { ...all, also: ['jade'] });
    expect(JSON.parse(r.text)).toEqual({ a: 'C:\\Users\\someone\\code', b: '/home/someone/x /home/runner/y', c: 'mail someone@example.com or x@users.noreply.github.com', d: 'someone said jaded' });
    expect(r.names).toBe(4);
  });
  it('does nothing that was not asked for', () => { const t = `/home/jade ${key('hf_', 34)}`; expect(clean(t, { secrets: false, names: false }).text).toBe(t); });
  it('is quick with a long session', () => { const t = 'a line of ordinary words /home/x/y and more\\n'.repeat(120_000), from = performance.now(); clean(t, { ...all, also: ['jade'] }); expect(performance.now() - from).toBeLessThan(4000); });
});
