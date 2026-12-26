// Skills of Hugging Face for coding agents: folders of instructions, put where the agent finds them.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, icon, textField, toggle } from '../c';
import { redraw } from '../load';
import { card } from '../views/parts';
import { hub, WHY_NO_HUB } from './api';
import { runList, startProgram } from './programs';

const SKILLS: [string, string][] = [['hf-cli', 'Everything the hf command can do'], ['huggingface-datasets', 'Look into datasets, search and filter rows'], ['huggingface-llm-trainer', 'Train language models as jobs'], ['huggingface-vision-trainer', 'Train models that see'], ['huggingface-community-evals', 'Measure models on this computer'], ['huggingface-trackio', 'Follow training with Trackio'], ['huggingface-papers', 'Look up and read papers'], ['huggingface-paper-publisher', 'Publish papers'], ['huggingface-tool-builder', 'Write scripts for Hugging Face'], ['huggingface-gradio', 'Build demos with Gradio'], ['transformers-js', 'Run models in JavaScript']];
let everywhere = true, folder = '';
export function skillsPart(): TemplateResult {
  const why = !hub() ? WHY_NO_HUB : !everywhere && !folder.trim() ? say('Write the folder of the project') : undefined;
  const run = (args: string[], title: string) => void startProgram({ kind: 'hf', args: [...args, ...(everywhere ? ['--global'] : [])], cwd: everywhere ? undefined : folder.trim(), title, place: 'skills' });
  return html`${card(html`<h2>${say('Skills for coding agents')}</h2><p>${say('A skill teaches Claude Code, Codex, Cursor or Gemini one kind of work. It is a folder of text on this computer.')}</p>
      ${toggle(say('For all projects'), everywhere, (v) => { everywhere = v; redraw(); })}${everywhere ? nothing : textField(say('Folder of the project'), folder, (v) => { folder = v; redraw(); }, { id: 'skills-folder' })}
      <div class="row wrap">${btn(say('Bring them up to date'), () => run(['skills', 'update'], say('Update the skills')), { icon: 'update', kind: 'tonal', disabled: !!why, why })}${btn(say('Look for more'), () => void startProgram({ kind: 'hf', args: ['skills', 'list'], title: say('Skills there are'), place: 'skills' }), { kind: 'text', icon: 'search', disabled: !hub(), why: hub() ? undefined : WHY_NO_HUB })}</div>`)}${runList('skills')}
    <ul class="h-grid small">${SKILLS.map(([n, about]) => html`<li class="card" data-key=${n}><div class="row"><span class="h-shape">${icon('school')}</span><span class="f1"><strong>${n}</strong><small class="muted">${say(about)}</small></span></div><div class="row end">${btn(say('Add it'), () => run(['skills', 'add', n], say`Add the skill ${n}`), { kind: 'tonal', icon: 'add', disabled: !!why, why })}</div></li>`)}</ul>`;
}
