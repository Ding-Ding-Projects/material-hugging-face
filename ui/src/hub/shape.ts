// The soft shapes behind initials, from the design's shape set.
import { svg, TemplateResult } from 'lit';
import { html } from '../words';
import data from '../../../design/icons.json';

const SHAPES = Object.entries((data as { shapes: Record<string, string> }).shapes).filter(([k]) => k !== 'pill' && k !== 'circle' && k !== 'tri' && k !== 'arch').map(([, d]) => d);
const TONES = ['s', 't', 'p', 'n'];
function hash(s: string): number { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
/** Two letters of a name on a shape that always belongs to it. */
export function shapeAvatar(name: string, size = 42, o: { spin?: boolean; letters?: string } = {}): TemplateResult {
  const h = hash(name);
  const last = name.split('/').pop() ?? name;
  return html`<span class="c-av tone-${TONES[h % TONES.length]} ${o.spin ? 'spin' : ''}" style=${`width:${size}px;height:${size}px`} aria-hidden="true"><svg viewBox="0 0 100 100">${svg`<path d=${SHAPES[(h >> 3) % SHAPES.length]}></path>`}</svg><b style=${`font-size:${Math.round(size * 0.4)}px`}>${(o.letters ?? last.slice(0, 1)).toUpperCase()}</b></span>`;
}
export const ICONS = (data as unknown as { icons: Record<string, [string, string]> }).icons;
export const MARK = SHAPES[0];
