// Turns the person's seed colour into a full Material 3 colour scheme, and applies the look,
// density, text size and motion choices. The plain look removes every custom style.
import { argbFromHex, hexFromArgb, themeFromSourceColor, Scheme } from '@material/material-color-utilities';
import { settings, Settings } from './settings';
import { motionVars } from './motion-model';
import tokens from '../../design/tokens.json';

const ROLES: (keyof ReturnType<Scheme['toJSON']>)[] = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer', 'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer', 'error', 'onError', 'errorContainer', 'onErrorContainer',
  'background', 'onBackground', 'surface', 'onSurface', 'surfaceVariant', 'onSurfaceVariant', 'outline', 'outlineVariant',
  'shadow', 'scrim', 'inverseSurface', 'inverseOnSurface', 'inversePrimary',
];

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

export function prefersDark(s: Settings): boolean {
  if (s.theme === 'dark') return true;
  if (s.theme === 'light') return false;
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export function reducedMotion(s: Settings): boolean {
  if (s.reducedMotion === 'on' || s.adhd.lowStimulation || !s.motion.on) return true;
  if (s.reducedMotion === 'off') return false;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The four accents drawn for this app. Another colour keeps the same surfaces and brings its own accent. */
export const ACCENTS: Record<string, { dark: Record<string, string>; light: Record<string, string> }> = {
  '#ffc53d': { dark: {}, light: {} },
  '#5fe3be': { dark: tokens.accents.jade, light: { p: '#00614C', onp: '#FFFFFF', pc: '#B4F0DC', onpc: '#00261C', gl: 'rgba(0,97,76,.18)' } },
  '#ff9e84': { dark: tokens.accents.coral, light: { p: '#94391D', onp: '#FFFFFF', pc: '#FFDACF', onpc: '#3A0E02', gl: 'rgba(148,57,29,.18)' } },
  '#96cbff': { dark: tokens.accents.sky, light: { p: '#0A4F92', onp: '#FFFFFF', pc: '#D3E7FF', onpc: '#001C38', gl: 'rgba(10,79,146,.18)' } },
};
/** The design's own colour names, for the accent and the light or dark choice in use. */
export function rolesFor(seed: string, dark: boolean): Record<string, string> {
  const base: Record<string, string> = { ...tokens.light, ...(dark ? tokens.dark : {}) };
  const own = ACCENTS[seed.toLowerCase()];
  if (own) return { ...base, ...(dark ? own.dark : own.light) };
  const m = schemeFor(seed, dark);
  return { ...base, p: m.primary, onp: m.onPrimary, pc: m.primaryContainer, onpc: m.onPrimaryContainer, gl: `color-mix(in srgb, ${m.primary} 26%, transparent)` };
}
/** The same colours under the names the Material components read. */
export function materialFrom(r: Record<string, string>, dark: boolean): Record<string, string> {
  return {
    primary: r.p, onPrimary: r.onp, primaryContainer: r.pc, onPrimaryContainer: r.onpc, secondary: r.s, onSecondary: dark ? r.bg : '#FFFFFF', secondaryContainer: r.sc, onSecondaryContainer: r.onsc,
    tertiary: r.t, onTertiary: dark ? r.bg : '#FFFFFF', tertiaryContainer: r.tc, onTertiaryContainer: r.ontc, error: r.e, onError: dark ? '#410002' : '#FFFFFF', errorContainer: r.ec, onErrorContainer: r.onec,
    background: r.bg, onBackground: r.on, surface: r.bg, onSurface: r.on, surfaceVariant: r.s3, onSurfaceVariant: r.on2, outline: r.ln2, outlineVariant: r.ln, shadow: '#000000', scrim: '#000000',
    inverseSurface: r.on, inverseOnSurface: r.bg, inversePrimary: r.pc, surfaceDim: r.bg, surfaceBright: r.s4, surfaceContainerLowest: r.s0, surfaceContainerLow: r.s1, surfaceContainer: r.s2, surfaceContainerHigh: r.s3, surfaceContainerHighest: r.s4,
  };
}

export function schemeFor(seed: string, dark: boolean): Record<string, string> {
  const theme = themeFromSourceColor(argbFromHex(seed));
  const scheme = (dark ? theme.schemes.dark : theme.schemes.light).toJSON() as Record<string, number>;
  const out: Record<string, string> = {};
  for (const r of ROLES) out[r as string] = hexFromArgb(scheme[r as string]);
  // Surface container tones from the neutral palette, as Material 3 defines them.
  const n = theme.palettes.neutral;
  const tones = dark
    ? { surfaceDim: 6, surfaceBright: 24, surfaceContainerLowest: 4, surfaceContainerLow: 10, surfaceContainer: 12, surfaceContainerHigh: 17, surfaceContainerHighest: 22 }
    : { surfaceDim: 87, surfaceBright: 98, surfaceContainerLowest: 100, surfaceContainerLow: 96, surfaceContainer: 94, surfaceContainerHigh: 92, surfaceContainerHighest: 90 };
  for (const [k, tone] of Object.entries(tones)) out[k] = hexFromArgb(n.tone(tone));
  return out;
}

export function applyTheme(s: Settings = settings.effective()): void {
  const root = document.documentElement;
  const plain = s.look === 'plain';
  root.dataset.look = s.look;
  root.dataset.density = s.density;
  root.dataset.motion = reducedMotion(s) ? 'reduced' : 'full';
  root.dataset.dark = String(prefersDark(s));
  // Durations in the stylesheet are multiplied by this, so a higher speed means a shorter wait.
  root.style.setProperty('--motion-scale', String(Math.round((1 / s.motionSpeed) * 100) / 100));
  const motion = motionVars(s.motion);
  for (const [k, v] of Object.entries(motion.vars)) root.style.setProperty(k, v);
  root.dataset.mOff = motion.off.join(' ');
  root.dataset.contrast = s.contrast ? 'more' : 'standard';
  root.dataset.ring = s.strongFocus ? 'strong' : 'standard';
  root.dataset.targets = s.largeTargets ? 'large' : 'standard';
  root.style.setProperty('--app-font-scale', String(s.fontScale));
  root.style.fontSize = `${16 * s.fontScale}px`;
  const plainSheet = document.getElementById('plain-look') as HTMLLinkElement | null;
  if (plainSheet) plainSheet.disabled = !plain;
  const modernSheet = document.getElementById('modern-look') as HTMLStyleElement | null;
  if (modernSheet) modernSheet.disabled = plain;
  if (plain) {
    for (const r of [...ROLES, 'surfaceContainer']) root.style.removeProperty(`--md-sys-color-${kebab(r as string)}`);
    // Stock controls and colours, in the theme the person chose.
    root.style.colorScheme = s.theme === 'system' ? 'light dark' : s.theme;
    return;
  }
  const roles = rolesFor(s.seedColor, prefersDark(s));
  const scheme = materialFrom(roles, prefersDark(s));
  for (const [k, v] of Object.entries(roles)) root.style.setProperty(`--${k}`, v);
  for (const [k, v] of Object.entries(scheme)) root.style.setProperty(`--md-sys-color-${kebab(k)}`, v);
  root.style.colorScheme = prefersDark(s) ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', scheme.surface);
}

export function watchSystem(): void {
  if (typeof matchMedia !== 'function') return;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => applyTheme());
}
