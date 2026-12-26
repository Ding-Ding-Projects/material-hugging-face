import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render, TemplateResult } from 'lit';
import { backend, until } from './hub-backend';
import all from '../src/hub/cli.json';
import { Cmd, commandArgs, commandsView, fromExample, lacking } from '../src/hub/commands';
import { join } from '../src/hub/programs';
import { watchArgs } from '../src/hub/publish';
import { startState, state } from '../src/hub/state';
import { setRerender } from '../src/load';

const cmd = (n: string) => (all as Cmd[]).find((c) => c.name === n)!;

describe('the forms of the hf command', () => {
  it('has every command once, with a use and an explanation', () => {
    expect(all.length).toBeGreaterThan(150);
    expect(new Set(all.map((c) => c.name)).size).toBe(all.length);
    for (const c of all as Cmd[]) { expect(c.about, c.name).toBeTruthy(); expect(c.usage.startsWith(c.name.split(' ')[0]), c.name).toBe(true); for (const o of c.opts) expect(o.flag, c.name).toMatch(/^--[a-z]/); expect(c.opts.some((o) => /token$/.test(o.flag) && o.flag === '--token')).toBe(false); }
  });
  it('writes options, repeated ones and words in their order', () => {
    expect(commandArgs(cmd('upload'), { 'arg:REPO_ID': 'me/x', 'arg:LOCAL_PATH': './a b', '--exclude': '*.tmp\n*.log', '--private': 'yes', '--create-pr': 'no' })).toEqual(['upload', '--private', '--exclude', '*.tmp', '--exclude', '*.log', '--no-create-pr', 'me/x', './a b']);
    expect(commandArgs(cmd('jobs run'), { 'arg:IMAGE': 'python:3.12', 'arg:COMMAND': 'python\n-c\nprint(1)', '--detach': 'yes' })).toEqual(['jobs', 'run', '--detach', 'python:3.12', 'python', '-c', 'print(1)']);
    expect(commandArgs(cmd('repos delete'), { 'arg:REPO_ID': '--yes' })).toEqual(['repos', 'delete', '--', '--yes']);
  });
  it('says what is missing, also a word before one that is given', () => {
    expect(lacking(cmd('upload'), {})).toEqual(['REPO_ID']);
    expect(lacking(cmd('upload'), { 'arg:REPO_ID': 'a/b', 'arg:PATH_IN_REPO': 'x' })).toEqual(['LOCAL_PATH']);
  });
  it('fills the form from every example so that the same command comes out', () => {
    let same = 0, of = 0;
    for (const c of all as Cmd[]) for (const e of c.examples) {
      if (!e.startsWith(`hf ${c.name} `) || /[|\\$<>`]|'.*".*'/.test(e)) continue;
      of++;
      const v = fromExample(c, e), again = commandArgs(c, fromExample(c, `hf ${commandArgs(c, v).map((w) => (/^[^\s"']+$/.test(w) ? w : `"${w}"`)).join(' ')}`));
      if (JSON.stringify(again) === JSON.stringify(commandArgs(c, v))) same++; else console.log(e, again);
    }
    expect(of).toBeGreaterThan(100); expect(same).toBe(of);
  });
  it('shows what a program writes the way a terminal does', () => {
    expect(join(join('a\n10%', '\r50%'), '\r100%\nend')).toBe('a\n100%\nend');
    expect(join('', '\u001b[32mok\u001b[0m\r\n')).toBe('ok\n');
    expect(join('old', '\r')).toBe('');
  });
  it('watches a folder with the time between and what to leave out', () => { expect(watchArgs({ type: 'dataset', repo: 'me/d', folder: '/x y', into: '', minutes: '5', skip: '*.tmp\n', private: true } as any)).toEqual(['upload', 'me/d', '/x y', '.', '--type', 'dataset', '--every', '5', '--private', '--exclude', '*.tmp']); });
});

describe('with the app', () => {
  let b: Awaited<ReturnType<typeof backend>>;
  const host = document.createElement('div');
  const draw = () => render(commandsView(['version']) as TemplateResult, host);
  beforeAll(async () => { document.body.append(host); b = await backend(); setRerender(draw); startState(); await until(() => state.ready, 'the start'); });
  afterAll(() => b.close());
  it('runs a command, shows what it says and can be cleared', async () => {
    const h = (globalThis as any).materialHuggingFace.hub, sent: any[] = [];
    let tell: (e: any) => void = () => {};
    h.on = (n: string, fn: any) => { if (n === 'program') tell = fn; return () => {}; };
    h.runProgram = async (r: any) => { sent.push(r); return { ok: true }; };
    draw(); await until(() => host.textContent!.includes('hf version'), 'the form');
    const press = (label: string) => [...host.querySelectorAll<HTMLElement>('md-filled-button, md-text-button, md-filled-tonal-button, button')].find((x) => x.textContent!.trim().endsWith(label))!.click();
    press('Run it here'); await until(() => sent.length, 'the start');
    expect(sent[0]).toMatchObject({ kind: 'hf', args: ['version'], command: 'version' });
    tell({ key: sent[0].key, type: 'begin' }); tell({ key: sent[0].key, type: 'out', text: 'version: 2.8.0\n' }); tell({ key: sent[0].key, type: 'end', code: 0 });
    expect(host.querySelector('.h-log')!.textContent).toContain('2.8.0');
    press('Clear'); expect(host.querySelector('.h-log')).toBeNull();
  });
});
