// The hosted page starts here. It is made from the parts of the desktop app, without anything that
// reaches a computer directly: all of that goes through the server.
import './first';
import '@fontsource-variable/google-sans-flex/full.css';
import '@fontsource-variable/google-sans-code';
import 'material-symbols/rounded.css';
import '@app/md';
import '@material/web/progress/circular-progress.js';
import appCss from '@app/styles/app.css?inline';
import shellCss from '@app/styles/shell.css?inline';
import recordsCss from '@app/styles/records.css?inline';
import lookCss from '@app/styles/modern.css?inline';
import personalCss from '@app/styles/personal.css?inline';
import workspaceCss from '@app/styles/workspace.css?inline';
import hubCss from '@app/styles/hub.css?inline';
import glassCss from '@app/styles/glass.css?inline';
import googleCss from '@app/styles/google.css?inline';
import filmCss from '@app/styles/film.css?inline';
import ownCss from './web.css?inline';
import bothCss from './both.css?inline';
import { applyTheme, themeKey, watchSystem } from '@app/theme';
import { spread, watchPress } from '@app/motion/drama';
import { shapeVars } from '@app/shapes';
import { settings } from '@app/settings';
import { startShell } from './shell';
import { begin } from './net';
import { startPhone } from './phone';

const add = (css: string, id = '') => { const s = document.createElement('style'); if (id) s.id = id; s.textContent = css; document.head.append(s); };
add([appCss, shellCss, recordsCss, lookCss, personalCss, workspaceCss, hubCss, glassCss, googleCss, filmCss, ownCss].join('\n'), 'modern-look'); add(bothCss);
for (const [name, value] of Object.entries(shapeVars())) document.documentElement.style.setProperty(name, value);
applyTheme(); watchSystem(); watchPress();
let shade = themeKey();
settings.subscribe(() => { const now = themeKey(); if (now === shade) applyTheme(); else { shade = now; spread(() => applyTheme()); } });
setInterval(() => applyTheme(), 60_000);
startShell(document.getElementById('app')!); startPhone(); void begin();
// A menu opened with the mouse gets the keyboard too, so Escape and the arrows work. A phone gets the first line, which raises no keyboard.
for (const kind of ['contextmenu', 'click']) addEventListener(kind, () => setTimeout(() => { const menu = document.querySelector('.context-menu'); if (menu && !menu.contains(document.activeElement)) menu.querySelector<HTMLElement>(matchMedia('(pointer: coarse)').matches ? '[role=menuitem]' : 'md-outlined-text-field, input, [role=menuitem]')?.focus(); }, 80));
