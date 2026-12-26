import test from 'node:test';
import assert from 'node:assert/strict';
import { createTracker, trackerAt } from '../src/hf/tracker.mjs';

test('a tracker is a Space or an address on this computer, nothing else', () => {
  assert.equal(trackerAt('Me/My_Track.io').base, 'https://me-my-track-io.hf.space');
  assert.deepEqual(trackerAt('http://127.0.0.1:7860/?project=x&write_token=secret'), { base: 'http://127.0.0.1:7860', away: false });
  for (const bad of ['https://example.com', 'http://x.hf.space', 'file:///etc/passwd', '', 'http://169.254.169.254/']) assert.throws(() => trackerAt(bad), /Write owner/);
});

test('the token goes only to a Space of your own, and only reading is possible', async () => {
  const sent = [], ask = createTracker({ token: () => 'hf_secret', mine: (n) => n === 'me', fetch: async (url, o) => { sent.push([url, o.headers.authorization]); return new Response('{"data":["a"]}'); } });
  assert.deepEqual(await ask({ at: 'me/trackio', name: 'get_all_projects' }), { ok: true, data: ['a'] });
  await ask({ at: 'other/trackio', name: 'get_all_projects' }); await ask({ at: 'https://me-trackio.hf.space', name: 'get_all_projects' }); await ask({ at: 'http://localhost:7860', name: 'get_all_projects' });
  assert.deepEqual(sent.map((s) => s[1]), ['Bearer hf_secret', undefined, undefined, undefined]);
  assert.equal((await ask({ at: 'me/trackio', name: 'delete_run' })).ok, false);
  assert.equal(sent.length, 4);
});

test('a sleeping Space and something that is no tracker are told apart', async () => {
  const at = (status, text) => createTracker({ token: () => undefined, fetch: async () => new Response(text, { status }) });
  assert.match((await at(503, '<html>')({ at: 'a/b', name: 'get_alerts' })).error, /asleep/);
  assert.match((await at(200, '<html>')({ at: 'http://localhost:1', name: 'get_alerts' })).error, /not a Trackio/);
  assert.equal((await at(404, '{"error":"Unknown API: x"}')({ at: 'a/b', name: 'get_alerts' })).error, 'Unknown API: x');
});
