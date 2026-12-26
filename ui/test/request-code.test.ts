import { describe, expect, it } from 'vitest';
import { requestCode } from '../src/hub/chat/request-code';
describe('a chat as code', () => {
  const r = { model: 'tiny/chat-7b:fastest', messages: [{ role: 'user', content: "It's me" }], params: { temperature: 0.5, stop: ['END'], own_thing: true } };
  it('writes Python with the token from the environment and unknown settings apart', () => {
    const c = requestCode(r, 'python'); expect(c).toContain('base_url="https://router.huggingface.co/v1"'); expect(c).toContain('os.environ["HF_TOKEN"]'); expect(c).toContain('temperature=0.5'); expect(c).toMatch(/extra_body=\{\n\s+"own_thing": True/);
  });
  it('quotes a shell line safely and asks a server of your own without a token', () => {
    expect(requestCode(r, 'curl')).toContain(`It'\\''s me`);
    const c = requestCode({ ...r, server: 'http://127.0.0.1:11434' }, 'curl'); expect(c).toContain('http://127.0.0.1:11434/v1/chat/completions'); expect(c).not.toContain('HF_TOKEN');
    expect(requestCode({ ...r, server: 'http://127.0.0.1:8080/v1/' }, 'js')).toContain('"http://127.0.0.1:8080/v1"');
  });
});
