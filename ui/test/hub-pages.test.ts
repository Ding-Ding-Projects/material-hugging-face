// Opens every page of the app with the real main-process code behind it and a made-up Hub.
import { LICENSES } from '../src/hub/licenses';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render, TemplateResult } from 'lit';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { viewFor } from '../src/shell';
import { refresh, setRerender } from '../src/load';
import { settings } from '../src/settings';
import { missing } from '../src/cantonese';

const ADDRESSES = ['home', 'chat/new', 'chat/compare', 'chat/settings', 'chat/library', 'chat/library/prompts', 'chat/library/archived', 'hub/models', 'tools/web', 'tools', 'tools/writer', 'tools/regex', 'tools/colour', 'tools/models', 'hub/datasets', 'hub/spaces', 'hub/papers', 'hub/collections', 'inference', 'inference/text-to-image',
  'compute/jobs', 'compute/schedules', 'compute/endpoints', 'compute/deploy', 'compute/deploy/tiny%2Fchat-7b', 'compute/buckets', 'compute/webhooks', 'compute/hardware', 'local/downloads', 'local/cache', 'local/servers', 'local/fits', 'local/plan', 'resets', 'publish', 'agents', 'agents/servers', 'agents/build/none', 'activity', 'train', 'train/guide', 'train/guide/model', 'train/guide/data', 'train/guide/where', 'train/guide/start', 'train/merge', 'train/shrink', 'train/runs', 'compute/containers', 'agents/sessions', 'agents/skills', 'evaluate', 'evaluate/own', 'evaluate/score', 'evaluate/leaderboards/tiny%2Fquestions', 'evaluate/arena', 'evaluate/run',
  'actions', 'actions/repo.info', 'commands', 'commands/upload', 'commands/jobs%20run', 'config', 'config/network', 'config/libraries', 'config/older', 'config/app', 'config/export', 'account', 'notifications',
  'repo/model/tiny%2Fchat-7b', 'repo/model/tiny%2Fchat-7b/files', 'repo/model/tiny%2Fchat-7b/files/main/config.json', 'repo/model/tiny%2Fchat-7b/community', 'repo/model/tiny%2Fchat-7b/commits', 'repo/model/tiny%2Fchat-7b/upload', 'repo/model/tiny%2Fchat-7b/settings', 'repo/model/tiny%2Fchat-7b/community/1',
  'repo/dataset/tiny%2Fquestions', 'repo/dataset/tiny%2Fquestions/viewer', 'repo/dataset/tiny%2Fquestions/sql', 'repo/space/tiny%2Fdemo-space', 'repo/space/tiny%2Fdemo-space/settings', 'paper/2401.00001', 'collection/tiny%2Ffavourites-1', 'user/tiny', 'org/tiny', 'org/tiny/groups', 'org/tiny/groups/g1', 'org/tiny/rules', 'org/tiny/tokens', 'org/tiny/log', 'org/tiny/numbers', 'org/tiny/money', 'org/tiny/more'];
const host = document.createElement('div');
let now = '';
const draw = () => { const [name, ...params] = now.split('/').map(decodeURIComponent); render(viewFor({ name, params, raw: now } as never) as TemplateResult, host); };

async function open(address: string): Promise<string> {
  now = address;
  location.hash = `#/${address}`;
  draw();
  await until(() => !host.querySelector('[data-loading]'), `${address} loading`);
  await new Promise((r) => setTimeout(r, 30));
  return (host.textContent ?? '').replace(/\s+/g, ' ');
}

for (const language of ['en', 'yue'] as const) {
  describe(`every page with an account, ${language}`, () => {
    let b: Awaited<ReturnType<typeof backend>>;
    beforeAll(async () => { document.body.append(host); settings.set({ language }); b = await backend(); setRerender(draw); startState(); await until(() => state.ready && state.accounts.length && state.config, 'the account'); missing.clear(); });
    afterAll(() => { setRerender(() => {}); b.close(); refresh(); settings.set({ language: 'en' }); });
    it.each(ADDRESSES)('%s', async (address) => {
      const text = await open(address);
      expect(host.querySelector('.error-panel')?.textContent?.replace(/\s+/g, ' ')).toBeUndefined();
      expect(text).not.toContain(language === 'en' ? 'That page does not exist' : '冇呢頁');
      expect(text.length).toBeGreaterThan(30);
      expect(text).not.toMatch(/undefined|\[object Object\]|NaN/);
    });
    if (language === 'yue') it('has Cantonese for all of its own words', () => {
      // Names of products, people, files and settings stay as they are.
      const NAMES = /^(Transformers|Diffusers|Spaces?|Bash, Zsh|Markdown|Pattern|JavaScript|Python|Modelfile|PowerShell|Command Prompt|Dockerfile|Inference Providers|DuckDB|CPU Basic|Nvidia A10G small(, \$1\.00\/h)?|question, answer, score|A\. Person|--max-model-len 32768|AdamW(, 8 bit)?|Adafactor|Lion, 8 bit|q_proj v_proj|Favourites|Repo id \*|[A-Z_, ]+( \*)?)$/;
      const own = [...missing].filter((s) => /[a-z]{3}/.test(s) && !/tiny|made-up|stand-in/i.test(s) && !NAMES.test(s) && !/^\*?\./.test(s) && !LICENSES.some(([, n]) => n === s) && !/^[a-z0-9$~."(*-][^ ]*$|^https?:/.test(s));
      expect(own.join(' | ')).toBe('');
    });
  });
}
