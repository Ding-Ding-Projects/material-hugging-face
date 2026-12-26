// Every picture the README shows is there, says what it shows, and is the file its record names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
test('the pictures of the README are the recorded ones and are described', () => {
  const about = JSON.parse(readFileSync(new URL('docs/pictures/about.json', root), 'utf8'));
  const shown = [...readFileSync(new URL('README.md', root), 'utf8').matchAll(/<img src="docs\/pictures\/([^"]+)" alt="([^"]*)"/g)];
  assert.ok(shown.length >= 18);
  for (const [, file, alt] of shown) assert.ok(about.pictures[file] && alt.length > 20, file);
  // Each article shows the page it is about.
  for (const name of readdirSync(new URL('docs/articles/', root))) {
    const [, alt, file] = /!\[([^\]]+)\]\(\.\.\/pictures\/([^)]+)\)/.exec(readFileSync(new URL(`docs/articles/${name}`, root), 'utf8')) ?? [];
    assert.ok(about.pictures[file] && alt.length > 20, name);
  }
  assert.deepEqual(readdirSync(new URL('docs/pictures/', root)).filter((f) => f.endsWith('.webp')).sort(), Object.keys(about.pictures));
  for (const [file, sum] of Object.entries(about.pictures)) assert.equal(createHash('sha256').update(readFileSync(new URL(`docs/pictures/${file}`, root))).digest('hex'), sum, file);
  assert.match(about.commit, /^[0-9a-f]{40}$/);
});
