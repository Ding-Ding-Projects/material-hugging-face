import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parse } from 'smol-toml';
import { createOtherApps, editToml, places, PROVIDER } from '../src/local/other-apps.mjs';

const link = { address: 'http://127.0.0.1:47811', key: 'local-key', models: [{ id: 'claude-sonnet-5', label: 'Tiny chat', tier: 'sonnet', source: 'hub', model: 'tiny/chat-7b' }] };
const make = async (platform = 'win32', isManaged = async () => false) => {
  const home = await mkdtemp(join(tmpdir(), 'mhf-apps-')), env = platform === 'win32' ? { APPDATA: join(home, 'R'), LOCALAPPDATA: join(home, 'L') } : {};
  const where = places({ platform, env, home }), dir = join(home, 'app');
  return { home, where, dir, apps: createOtherApps({ dir, where, isManaged }), put: async (p, s) => { await mkdir(dirname(p), { recursive: true }); await writeFile(p, s); } };
};
const read = (p) => readFile(p, 'utf8');

test('Claude gets a configuration of its own, and undoing gives every byte back', async () => {
  const { where, apps, put, home, dir } = await make();
  const usual = join(where.usual, 'claude_desktop_config.json'), meta = join(where.third, 'configLibrary', '_meta.json'), pack = join(home, 'L', 'Packages', 'Claude_pzs8abc', 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json');
  const a = '{ "mcpServers": {"x":{"command":"y"}} ,\n"keep":1}', b = '{"appliedId":"old","entries":[{"id":"old","name":"Work"}]}';
  await put(usual, a); await put(meta, b); await put(pack, '{}');
  await apps.connect('claude', link);
  const m = JSON.parse(await read(meta)), profile = JSON.parse(await read(join(where.third, 'configLibrary', `${m.appliedId}.json`)));
  assert.equal(m.entries.length, 2); assert.equal(m.entries[1].name, 'Material Hugging Face');
  assert.deepEqual([profile.inferenceProvider, profile.inferenceGatewayBaseUrl, profile.inferenceGatewayApiKey, profile.inferenceModels], ['gateway', link.address, 'local-key', [{ name: 'claude-sonnet-5', labelOverride: 'Tiny chat', anthropicFamilyTier: 'sonnet' }]]);
  assert.deepEqual([JSON.parse(await read(usual)).deploymentMode, JSON.parse(await read(usual)).mcpServers.x.command, JSON.parse(await read(pack)).deploymentMode], ['3p', 'y', '3p']);
  await apps.connect('claude', { ...link, key: 'second' }); // again, without losing what was there first
  assert.deepEqual((await apps.undo('claude')).changed, []);
  assert.equal(await read(usual), a); assert.equal(await read(meta), b); assert.equal(await read(pack), '{}');
  assert.deepEqual(await readdir(join(where.third, 'configLibrary')), ['_meta.json']);
  assert.deepEqual(await readdir(where.third), ['configLibrary']); assert.deepEqual(await readdir(dir), ['connected.json']);
});

test('what the other app wrote since stays when it is undone', async () => {
  const { where, apps, put } = await make('linux');
  await put(where.codex, 'model = "gpt-x"\n\n[projects."/a"]\ntrust_level = "trusted"\n'); await apps.connect('codex', link); await apps.connect('claude', link);
  await writeFile(where.codex, `${await read(where.codex)}\n[tui]\ntheme = "dark"\n`);
  const c = join(where.third, 'claude_desktop_config.json'); await writeFile(c, JSON.stringify({ ...JSON.parse(await read(c)), later: 1 }));
  assert.equal((await apps.undo('codex')).changed.length, 1); await apps.undo('claude');
  assert.deepEqual(JSON.parse(JSON.stringify(parse(await read(where.codex)))), { model: 'gpt-x', projects: { '/a': { trust_level: 'trusted' } }, tui: { theme: 'dark' } });
  assert.deepEqual(JSON.parse(await read(c)), { later: 1 });
});

test('Codex keeps all other text of its settings', async () => {
  const before = '# mine\r\nmodel = "gpt-x" # the best\r\napproval_policy = "on-request"\r\nmodel_providers.other.name = "O"\r\n\r\n[mcp_servers.a]\r\ncommand = "x"\r\nmodel = "inside a table"\r\n';
  const v = { values: { model: 'tiny/chat-7b', model_provider: PROVIDER, model_catalog_json: 'C:\\Users\\Å b\\m.json', web_search: 'disabled' }, provider: { name: 'M', base_url: 'http://127.0.0.1:1/v1', wire_api: 'responses' } };
  const usual = before.replace('model_providers.other.name = "O"\r\n', ''), out = editToml(usual, v), o = parse(out);
  assert.ok(out.includes('# mine\r\n') && out.includes('model = "inside a table"\r\n') && !/[^\r]\n/.test(out));
  assert.deepEqual([o.model, o.model_catalog_json, o.approval_policy, o.mcp_servers.a.model, o.model_providers[PROVIDER].wire_api], ['tiny/chat-7b', 'C:\\Users\\Å b\\m.json', 'on-request', 'inside a table', 'responses']);
  assert.deepEqual(Object.keys(parse(editToml(before, v)).model_providers).sort(), [PROVIDER, 'other']); // written with dots at the top
  assert.throws(() => editToml('model = ', v), /cannot be read/);
  assert.throws(() => editToml('notes = """\n[x]\nmodel = "a"\n"""\n', v), /does not change safely/);
  const { where, apps, put } = await make('linux'); await put(where.codex, usual); await apps.connect('codex', link); await apps.undo('codex'); assert.equal(await read(where.codex), usual);
});

test('a managed computer and a damaged file are left alone', async () => {
  const a = await make('linux', async () => true); await assert.rejects(a.apps.connect('claude', link), /organization manages/); assert.deepEqual(await readdir(a.home), []);
  const b = await make('linux'); await b.put(join(b.where.usual, 'claude_desktop_config.json'), '{oops'); await assert.rejects(b.apps.connect('claude', link), /cannot be read/);
  assert.equal(await read(join(b.where.usual, 'claude_desktop_config.json')), '{oops'); await assert.rejects(readdir(b.where.third));
});
