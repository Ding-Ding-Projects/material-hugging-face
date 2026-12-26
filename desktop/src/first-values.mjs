// What a person answered during the one-command setup. It is used once, at the next start, and then
// taken away, so later changes in the app are never undone by it.
import { readFile, rm } from 'node:fs/promises';

const LOOKS = ['modern', 'plain'], LANGUAGES = ['en', 'yue', 'both'];
export async function takeFirstValues(file, config) {
  let v;
  try { v = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')); } catch (e) { if (e.code !== 'ENOENT') await rm(file, { force: true }).catch(() => {}); return {}; }
  await rm(file, { force: true });
  const wrong = [];
  // Only what the setup asks about, each checked the same way as on the Configuration page.
  for (const name of ['HF_HOME', 'HF_ENDPOINT']) if (typeof v?.variables?.[name] === 'string') { const r = await config.set(name, v.variables[name]); if (!r.ok) wrong.push(`${name}: ${r.error}`); }
  return { ...(LOOKS.includes(v?.look) ? { look: v.look } : {}), ...(LANGUAGES.includes(v?.language) ? { language: v.language } : {}), ...(wrong.length ? { wrong } : {}) };
}
