// The connection to Claude and Codex, tried with the real desktop apps on a computer that is thrown
// away: both are fetched from their makers and installed, set up, opened, and put back. The models are
// a stand-in on the same computer, and no account is used.
import { createServer } from 'node:http';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createAppSetup, powershell } from '../desktop/src/local/app-setup.mjs';
import { createLinks } from '../desktop/src/local/links.mjs';
import { runOllama } from '../desktop/src/local/ollama.mjs';
import { places } from '../desktop/src/local/other-apps.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), asked = [], bad = [];
const up = createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c; const o = b ? JSON.parse(b) : {}; asked.push(`${req.url} ${o.model}`); res.writeHead(200, { 'content-type': 'text/event-stream' });
  const say = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`), text = 'ready, says the stand-in';
  if (req.url.endsWith('messages')) {
    say('message_start', { message: { id: 'm1', type: 'message', role: 'assistant', model: o.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }); say('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); say('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
    say('content_block_stop', { index: 0 }); say('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }); say('message_stop', {});
  } else {
    const item = { id: 'i1', type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] };
    say('response.created', { response: { id: 'r1', status: 'in_progress' } }); say('response.output_item.added', { output_index: 0, item: { ...item, content: [] } }); say('response.output_text.delta', { item_id: 'i1', output_index: 0, content_index: 0, delta: text }); say('response.output_item.done', { output_index: 0, item }); say('response.completed', { response: { id: 'r1', status: 'completed', output: [item], usage: { input_tokens: 1, output_tokens: 5, total_tokens: 6 } } });
  }
  res.end();
});
await new Promise((r) => up.listen(0, '127.0.0.1', r));
const dir = join(tmpdir(), 'mhf-connect'), where = places();
const before = { [where.codex]: 'model = "gpt-5"\n\n[tui]\nnotifications = true\n', [join(where.usual, 'claude_desktop_config.json')]: '{ "mcpServers": {} }' };
for (const [p, t] of Object.entries(before)) { await mkdir(dirname(p), { recursive: true }); await writeFile(p, t); }
const setup = createAppSetup({ dir: join(dir, 'setup') });
const seen = [], links = createLinks({ dir: () => dir, setup, hub: () => ({ base: `http://127.0.0.1:${up.address().port}`, token: 'hf_not_a_real_one', headers: {} }), fetcher: async (u, o) => { seen.push(String(u)); return fetch(u, o); } });
const ask = async (op, o = {}) => { const r = await links.run({ op, ...o }); if (!r.ok) throw new Error(r.error); return JSON.parse(r.output); };
/** What a person would read in the app's windows, taken from what it tells a screen reader. */
const read = async (id, name) => { const l = await setup.look(id, true); console.log(`-- ${name}, as a screen reader hears it`); console.log(await powershell(`Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; $ids = @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith('${l.place}') }).Id; $root = [Windows.Automation.AutomationElement]::RootElement; $out = @();
  for ($n = 0; $n -lt 2; $n++) { $out = @(); foreach ($w in $root.FindAll('Children', [Windows.Automation.Condition]::TrueCondition)) { if ($ids -contains $w.Current.ProcessId) { $out += "WINDOW $($w.Current.Name)"; foreach ($e in $w.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)) { if ($e.Current.Name) { $out += "  $($e.Current.ControlType.ProgrammaticName -replace 'ControlType.','') $($e.Current.Name)" } } } }; Start-Sleep 4 }
  ($out | Select-Object -First 160) -join [Environment]::NewLine`, { timeout: 120_000 }).catch((e) => `could not be read: ${e.message.slice(0, 300)}`)); };
/** Goes through the app's first questions like a new person would and asks the model something. It presses nothing that agrees to terms. */
async function talk(id) {
  const place = (await setup.look(id, true)).place, from = asked.length;
  for (let n = 0; n < 9; n++) {
    const did = await powershell(`Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms; $A = [Windows.Automation.AutomationElement]; $all = [Windows.Automation.Condition]::TrueCondition; $ids = @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith('${place}') }).Id
      $w = @($A::RootElement.FindAll('Children', $all) | Where-Object { $ids -contains $_.Current.ProcessId }) | Select-Object -First 1; if (-not $w) { 'no window'; return }
      $l = @($w.FindAll('Descendants', $all) | Where-Object { $_.Current.IsEnabled }); function kind($e) { $e.Current.ControlType.ProgrammaticName -replace 'ControlType.', '' }
      $words = ($l | ForEach-Object { $_.Current.Name }) -join ' | '; if ($words -match 'you agree|terms of|accept the') { "stopped at terms: $words"; return }
      $press = { param($e) $p = $null; if ($e.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke() } elseif ($e.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select() } elseif ($e.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) { $p.Expand() } elseif ($e.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$p)) { $p.Toggle() } }
      $box = $l | Where-Object { (kind $_) -in 'Edit', 'Group', 'Document' -and $_.Current.IsKeyboardFocusable -and $_.Current.Name -match 'prompt|message|ask |how can i help|do anything|describe a task|work on|chat with' -and $_.Current.Name -notmatch 'something else' } | Select-Object -First 1
      if ($box) { $box.SetFocus(); Start-Sleep 1; [Windows.Forms.SendKeys]::SendWait('hello'); Start-Sleep 1; [Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 12; "TYPED into $($box.Current.Name)"; return }
      $pick = $l | Where-Object { (kind $_) -in 'RadioButton', 'ListItem', 'MenuItem' } | Select-Object -First 1; $open = $l | Where-Object { (kind $_) -eq 'ComboBox' } | Select-Object -First 1
      if ($pick) { & $press $pick; "picked $($pick.Current.Name)"; Start-Sleep 1 } elseif ($open -and $open.Current.Name -match 'select') { & $press $open; Start-Sleep 2; $i = @($w.FindAll('Descendants', $all) | Where-Object { (kind $_) -in 'ListItem', 'MenuItem', 'RadioButton' }) | Select-Object -First 1; if ($i) { & $press $i; "chose $($i.Current.Name)" } else { 'the list stayed empty' }; Start-Sleep 1 }
      foreach ($re in '^(continue|next|get started|start|done|finish|let.s go|go to )', '^(skip|not now|maybe later|close dialog|got it|no thanks|dismiss)') { $b = @($w.FindAll('Descendants', $all) | Where-Object { (kind $_) -eq 'Button' -and $_.Current.IsEnabled -and $_.Current.Name -match $re }) | Select-Object -First 1; if ($b) { & $press $b; "pressed $($b.Current.Name)"; break } }`, { timeout: 120_000 }).catch((e) => `could not: ${e.message.slice(0, 200)}`);
    console.log(`  step ${n + 1}:`, did.replace(/\r?\n/g, '; ').slice(0, 700)); await wait(5000); if (/TYPED|terms/.test(did)) break;
  }
  await wait(8000); await read(id, 'after the talk'); console.log('ASKED BY THE APP:', asked.slice(from).join(', ') || 'nothing');
}
const tree = async (d, n = 3) => { for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) { if (/^(Cache|Code Cache|GPUCache|Dawn|blob|Partitions|vm_bundles)/i.test(e.name)) continue; console.log('   ', join(d, e.name)); if (e.isDirectory() && n) await tree(join(d, e.name), n - 1); } };

for (const id of (process.argv[2] ?? 'claude,codex').split(',')) {
  console.log(`\n== ${id}`);
  try {
    const here = process.argv[3]; // a real model of Ollama, fetched and run here, in place of the stand-in
    await ask('link-go', { app: id, context: here ? 16_384 : undefined, models: [here ? { source: 'ollama', model: here } : { source: 'hub', model: 'tiny/chat-7b', label: 'Tiny chat from the check' }] });
    let last = ''; for (;;) { const j = (await ask('link-state')).apps.find((a) => a.id === id).job, s = j.steps.find((x) => x.state === 'running'), now = s ? `${s.id}: ${s.detail}` : j.state; if (now !== last) console.log((last = now), s?.total ? `${Math.round(s.total / 1e6)} MB` : ''); if (j.state !== 'running') { if (j.state !== 'done') throw new Error(j.error); break; } await wait(300); }
    if (here) { const j = (await ask('link-state')).apps.find((a) => a.id === id).job; console.log('the real model said:', JSON.stringify(j.said), 'and again:', JSON.stringify(await ask('link-try', { app: id }))); console.log('undo', JSON.stringify(await ask('link-undo', { app: id }))); await runOllama({ op: 'ollama-stop' }); continue; }
    console.log(JSON.stringify(await setup.look(id, true)));
    console.log(await powershell(`$p = Get-AppxPackage | Where-Object { $_.Name -match 'Claude|OpenAI' }; $p | ForEach-Object { "$($_.Name) $($_.Version) $($_.SignatureKind) $($_.Publisher)"; $m = Get-Content -Raw -LiteralPath (Join-Path $_.InstallLocation 'AppxManifest.xml'); [regex]::Matches($m, '<[^>]*(Virtualization|unvirtualized|Protocol |ExecutionAlias)[^>]*>') | ForEach-Object { '  ' + $_.Value } }`));
    const asks = asked.length; await wait(45_000); await read(id, 'opened');
    const s = (await ask('link-state')).apps.find((a) => a.id === id); console.log('open:', s.open, 'asked by the app itself:', asked.slice(asks).join(', ') || 'nothing');
    if (!s.open) bad.push(`${id} is not open after its start`);
    if (id === 'claude') { await tree(where.third); for (const p of await readdir(where.packages)) if (/^Claude_/.test(p)) await tree(join(where.packages, p, 'LocalCache'), 4); const meta = JSON.parse(await readFile(join(where.third, 'configLibrary', '_meta.json'), 'utf8')); console.log('meta', JSON.stringify(meta), 'profile keys', Object.keys(JSON.parse(await readFile(join(where.third, 'configLibrary', `${meta.appliedId}.json`), 'utf8'))).join(' ')); }
    else { await tree(join(homedir(), '.codex'), 1); console.log((await readFile(where.codex, 'utf8')).replace(/token = ".*"/g, 'token = …')); }
    await setup.open(id, true); await wait(20_000); await read(id, 'opened again'); await talk(id);
    await powershell(`Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith('${(await setup.look(id, true)).place}') } | Stop-Process -Force`).catch(() => {}); await wait(2000);
    console.log('undo', JSON.stringify(await ask('link-undo', { app: id })));
    const p = id === 'codex' ? where.codex : join(where.usual, 'claude_desktop_config.json'), now = existsSync(p) ? await readFile(p, 'utf8') : '(gone)';
    console.log(now === before[p] ? 'the settings are as they were' : `the settings now:\n${now}`); if (/deploymentMode|material_hugging_face|tiny\/chat/.test(now)) bad.push(`${id} still holds our settings`);
  } catch (e) { console.log('FAILED', e.message); bad.push(`${id}: ${e.message}`); }
}
await links.stop(); up.close(); console.log(bad.length ? `\nNot right:\n${bad.join('\n')}` : '\nAll right.'); process.exit(bad.length ? 1 : 0);
