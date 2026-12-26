// Turns the reference of the hf command, as kept in huggingface/huggingface_hub, into the list the
// Commands page draws its forms from. Run it again after the copy of huggingface_hub is updated:
//   node scripts/read-cli.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), from = 'huggingface/huggingface_hub/docs/source/en/package_reference/cli.md';
const LEAVE = new Set(['--help', '--token', '--profile', '--skills', '--install-completion', '--show-completion']);

export function readCli(text) {
  const out = [], parts = text.replace(/<!--[\s\S]*?-->/g, '').split(/^#{2,6} `hf ([^`]+)`\s*$/m).slice(1);
  for (let i = 0; i < parts.length; i += 2) {
    const name = parts[i].split(' | ')[0], body = parts[i + 1];
    if (/^\*\*Commands\*\*:/m.test(body)) continue; // only a heading for the commands under it
    const list = (title) => (new RegExp(`\\*\\*${title}\\*\\*:\\n\\n((?:\\*[^\\n]*\\n(?:  [^\\n]*\\n)*)+)`).exec(`${body}\n`)?.[1] ?? '').split(/^\* /m).slice(1).map((x) => x.replace(/\s*\n\s*/g, ' ').trim());
    const about = body.trim().split(/\n\n\*\*Usage/)[0].trim();
    const usage = /\$ hf ([^\n]+)/.exec(body)?.[1] ?? name;
    const args = list('Arguments').map((x) => { const m = /^`(\[?)([^`]*?)\]?(\.\.\.)?`(?:: )?([\s\S]*)$/.exec(x); return { name: m[2].replace(/^\[|\]$/g, ''), needed: !m[1], many: !!m[3], help: m[4].replace(/\s*\[required\]/, '').trim() }; });
    const opts = [];
    for (const x of list('Options')) {
      const m = /^`([^`]+)`(?:: )?([\s\S]*)$/.exec(x); if (!m) continue;
      const [yes, no] = m[1].split(' / '), names = yes.split(', '), last = /^(\S+)(?: (.+))?$/.exec(names.at(-1)), flag = [...names.slice(0, -1), last[1]].find((n) => n.startsWith('--')) ?? last[1];
      if (LEAVE.has(flag)) continue;
      const kind = last[2] ?? '', choices = /^\[(.+)\]$/.exec(kind)?.[1].split('|');
      const short = names.find((n) => /^-[A-Za-z]$/.test(n));
      opts.push({ flag, ...(short ? { short } : {}), ...(no ? { no } : {}), type: !kind ? 'yes' : choices ? 'choice' : /INTEGER|FLOAT/.test(kind) ? 'number' : 'text', ...(choices ? { choices } : {}), help: m[2].replace(/\s*\[required\]/, '').trim(), ...(/\[required\]/.test(m[2]) ? { needed: true } : {}) });
    }
    const examples = (/^Examples\n([\s\S]*?)\n\n/m.exec(`${body}\n\n`)?.[1] ?? '').split('\n').map((l) => l.trim().replace(/^\$ /, '').replace(/\s+# .*$/, '')).filter((l) => l.startsWith('hf '));
    out.push({ name, about, usage, args, opts, examples, ...(/global \[formatting/.test(body) ? { json: true } : {}) });
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = existsSync(root + from) ? readFileSync(root + from, 'utf8') : execFileSync('git', ['show', `HEAD:${from}`], { cwd: root, encoding: 'utf8', maxBuffer: 50_000_000 });
  const list = readCli(text);
  writeFileSync(`${root}ui/src/hub/cli.json`, `${JSON.stringify(list)}\n`);
  console.log(`${list.length} commands`);
}
