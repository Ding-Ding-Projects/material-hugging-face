// Pictures of the app as it runs, taken by a script against a made-up Hub.
import { TemplateResult } from 'lit';
import { html } from '@app/words';
import { tp } from '@app/i18n';
import { btn, iconBtn } from '@app/c';
import { load, redraw } from '@app/load';
import { cantonese } from '@app/cantonese';
import { openModal } from '@app/modal';
import { newSearch, searchBox, filterBy } from '@app/regex/search-box';
import { pageHeader, empty } from '@app/views/parts';
interface Picture { id: string; t: string; tYue: string; about: string }
const search = newSearch(), name = (p: Picture) => (cantonese() ? p.tYue : p.t), src = (p: Picture) => `../pictures/${p.id}.webp`;
function look(list: Picture[], at: number): void {
  openModal((m) => { const p = list[at], go = (n: number) => { at = (at + n + list.length) % list.length; m.redraw(); };
    return html`<div class="sheet-head"><h2>${name(p)}</h2>${iconBtn('chevron_left', tp('The one before', '上一張'), () => go(-1))}${iconBtn('chevron_right', tp('The next one', '下一張'), () => go(1))}${iconBtn('close', tp('Close', '關閉'), () => m.close())}</div><img class="wd-photo" src=${src(p)} alt=${p.about}><p data-user-text>${p.about}</p><p><a href=${src(p)} download>${tp('Save the picture', '儲存張相')}</a></p>`; }, { label: tp('Picture', '相'), className: 'sheet wd-sheet' });
}
export const picturesView = (): TemplateResult => load('pictures', () => fetch('./pictures.json').then((r) => r.json()), (all: Picture[]) => {
  const { items } = filterBy(search, all, (p) => `${p.t} ${p.tYue} ${p.about}`, redraw);
  return html`${pageHeader(tp('Pictures', '相'), tp('The real app as it runs. The accounts, models and people in them are made up.', '真程式行緊嘅樣。入面嘅帳戶、模型同人都係虛構。'))}
    <div class="wd-filter">${searchBox({ label: tp('Find a picture', '搵相'), state: search, onChange: redraw, id: 'pictures-search' })}</div>
    ${items.length ? html`<ul class="wd-photos">${items.map((p, i) => html`<li data-m="picture:${p.id}"><button class="wd-open" @click=${() => look(items, i)}><img src=${src(p)} alt=${p.about} loading="lazy" width="1280" height="820"><strong>${name(p)}</strong></button></li>`)}</ul>` : empty(tp('No picture matches that.', '冇相啱呢個字。'), 'photo_library', btn(tp('Clear the search', '清除搜尋'), () => { search.text = ''; redraw(); }, { kind: 'text' }))}`;
});
