// The workshop starts here: the looks of the app with the pages of the website.
import './first';
import { zh } from '@app/cantonese';
import '@fontsource-variable/google-sans-flex/full.css';
import '@fontsource-variable/google-sans-code';
import 'material-symbols/rounded.css';
import '@app/md';
import modernCss from '@app/styles/app.css?inline';
import shellCss from '@app/styles/shell.css?inline';
import recordsCss from '@app/styles/records.css?inline';
import personalCss from '@app/styles/personal.css?inline';
import lookCss from '@app/styles/modern.css?inline';
import workspaceCss from '@app/styles/workspace.css?inline';
import dockviewCss from '@app/styles/dockview.css?inline';
import { applyTheme, themeKey, watchSystem } from '@app/theme';
import { spread, watchPress } from '@app/motion/drama';
import { shapeVars } from '@app/shapes';
import { watchFrames } from '@app/glass';
import { settings } from '@app/settings';
import { startShell, initTabs } from './shell';
import { saveVocabulary } from '@app/vocab';
import { celebrate } from '@app/celebrate';
import { sound, toast } from '@app/ui';
import { maybeDimSum } from '@app/dimsum';
import { startOnboarding } from '@app/onboarding';
import { t } from '@app/i18n';
import hubCss from '@app/styles/hub.css?inline';
import chatCss from '@app/styles/chat.css?inline';
import apiCss from '@app/styles/api.css?inline';
import toolsCss from '@app/styles/tools.css?inline';
import webCss from '@app/styles/web.css?inline';
import machinesCss from '@app/styles/machines.css?inline';
import glassCss from '@app/styles/glass.css?inline';
import googleCss from '@app/styles/google.css?inline';
import meterCss from '../src/meter.css?inline';
import webPageCss from './web.css?inline';

// The docked panels are placed by their own rules in both looks.
const dock = document.createElement('style');
dock.textContent = dockviewCss;
document.head.prepend(dock);
const modern = document.createElement('style');
modern.id = 'modern-look';
modern.textContent = [modernCss, shellCss, recordsCss, lookCss, personalCss, workspaceCss, toolsCss, apiCss, machinesCss, webCss, hubCss, chatCss, glassCss, googleCss, meterCss, webPageCss].join('\n');
document.head.append(modern);
for (const [name, value] of Object.entries(shapeVars())) document.documentElement.style.setProperty(name, value);
applyTheme();
watchSystem();
watchFrames(() => applyTheme());
watchPress();
let shade = themeKey();
settings.subscribe(() => { const now = themeKey(); if (now === shade) applyTheme(); else { shade = now; spread(() => applyTheme()); } });
setInterval(() => applyTheme(), 60_000); // schedules can switch looks while the app is open
initTabs();
startShell(document.getElementById('app')!);

// Drop a personal-wording JSON anywhere on the window.
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', async (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (!f || !/json$/i.test(f.name + f.type)) return;
  e.preventDefault();
  const r = saveVocabulary(await f.text());
  if (r.ok) celebrate(r.vocabulary.name);
  else { sound('invalid'); toast(`The dropped file was not used: ${zh(r.error)}`, { tone: 'error' }); }
});

// A menu opened with the mouse gets the keyboard too, so Escape and the arrows work. A phone gets the first line, which raises no keyboard.
for (const kind of ['contextmenu', 'click']) addEventListener(kind, () => setTimeout(() => {
  const menu = document.querySelector('.context-menu');
  if (menu && !menu.contains(document.activeElement)) menu.querySelector<HTMLElement>(matchMedia('(pointer: coarse)').matches ? '[role=menuitem]' : 'md-outlined-text-field, input, [role=menuitem]')?.focus();
}, 80));

if (!settings.get().onboarded) startOnboarding();
else void maybeDimSum();
