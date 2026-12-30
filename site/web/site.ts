// The facts of this site, written when it was built: every version of the app and every design.
import { load } from '@app/load';
import type { TemplateResult } from 'lit';
export interface FileOf { name: string; size: number; url: string }
export interface Version { v: string; date: string; files: Partial<Record<'online' | 'setup' | 'portable' | 'ext' | 'sumsWin' | 'deb' | 'appimage' | 'tar' | 'sumsLinux', FileOf>> }
export interface Design { id: string; t: string; tYue: string; g: string; gYue: string; w: number; h: number; file: string }
export interface Site { releases: Version[]; designs: Design[]; built: string; zip: number }
let site: Promise<Site> | undefined;
export const facts = (): Promise<Site> => (site ??= fetch('./site.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch((e) => { site = undefined; throw e; }));
export const withSite = (view: (s: Site) => TemplateResult): TemplateResult => load('site', facts, view);
export const mb = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${Math.round(n / 1e6)} MB`);
