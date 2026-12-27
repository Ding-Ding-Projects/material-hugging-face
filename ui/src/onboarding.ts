// First-run setup: choose where the data comes from, a look and a language, then start.
import { nothing } from 'lit';
import { settings } from './settings';
import { btn, icon, plain, select } from './c';
import { refresh } from './load';
import { t, tf } from './i18n';
import { openModal, Modal } from './modal';
import { toast } from './ui';
import { html } from './words';
import { buildLine } from './build';
import { accountStep, folderStep } from './hub/setup';
import { startTour } from './records/tour';

/** One shape for each step: it turns into the next one as the setup goes on. */
const ART = ['waving_hand', 'account_circle', 'hard_drive', 'palette', 'celebration'] as const;

export function startOnboarding(): void {
  // Closing the window half way keeps the place.
  let step = settings.get().setupStep;
  const redraw = (m: Modal) => () => m.redraw();
  let finished = false;
  openModal((m) => {
    const s = settings.get();
    const update = redraw(m);
    const steps = [
      { title: t('ob.welcome'), body: html`<p>${t('ob.welcome.body')}</p>` },
      { title: t('ob.account'), body: accountStep(update) },
      { title: t('ob.folder'), body: folderStep(update) },
      { title: t('ob.look'), body: html`
        ${select(t('set.look'), s.look, [['modern', t('set.look.modern')], ['plain', t('set.look.plain')]], (v) => { settings.set({ look: v as any }); update(); })}
        ${select(t('set.language'), s.language, [['en', 'English'], ['yue', '廣東話'], ['both', 'Both · 雙語']], (v) => { settings.set({ language: v as any }); update(); })}` },
      { title: t('ob.done'), body: html`<p>${t('ob.done.body')}</p>` },
    ];
    step = Math.min(Math.max(step, 0), steps.length - 1);
    const cur = steps[step];
    const last = step === steps.length - 1;
    return html`${plain() ? nothing : html`<div class="ob-art at-${step}" aria-hidden="true"><i></i><b>${icon(ART[step])}</b></div><div class="ob-dots" aria-hidden="true">${steps.map((_, i) => html`<i class=${i === step ? 'on' : i < step ? 'done' : ''}></i>`)}</div>`}
      <p class="muted">${tf('ob.step', { step: step + 1, of: steps.length })}</p>${step ? nothing : buildLine()}
      <h2 class="md-typescale-headline-small">${cur.title}</h2>${cur.body}
      <div class="row ob-go">${step > 0 ? btn(t('ob.back'), () => { step--; settings.set({ setupStep: step }); update(); }, { kind: 'text' }) : nothing}
        ${last ? nothing : btn(t('ob.skip'), () => m.close(), { kind: 'text' })}
        ${btn(last ? t('ob.start') : t('ob.next'), () => { if (last) { finished = true; m.close(); } else { step++; settings.set({ setupStep: step }); update(); } }, { important: true })}</div>`;
  }, { label: t('ob.welcome'), className: 'onboarding', onClose: () => {
    settings.set({ onboarded: true, ...(finished ? { setupStep: 0 } : {}) });
    refresh();
    if (finished && !settings.get().tourDone) toast(t('tour.offer'), { action: t('tour.take'), onAction: () => startTour(0), timeout: 12000 });
  } });
}
