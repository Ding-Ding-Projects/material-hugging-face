import type { Variant } from './variants.mjs';
export interface Machine { memory: number; cards?: { name?: string; memory: number; shared?: boolean }[]; disk?: number }
export interface Model { id: string; name: string; total: number; downloads: number; likes: number; context?: number; sees: boolean; code: boolean; thinks: boolean; at?: string; versions?: Variant[] }
export interface Verdict { group: 'well' | 'push' | 'no'; quant: string; size: number; need: number; sure?: boolean; where: 'card' | 'both' | 'processor' | 'none'; why: 'card' | 'shared' | 'experts' | 'small' | 'spills' | 'slow' | 'squeezed' | 'disk' | 'memory' }
export type Judged = Model & Verdict;
export function sizeAt(total: number, quant: string): number;
export function need(size: number): number;
export function active(name: string, total: number): number;
export function judge(model: { id: string; total: number; versions?: Variant[] }, pc: Machine): Verdict;
export function familyOf(id: string): string;
export function gather(list: any[]): Model[];
export function sorted(models: Model[], pc: Machine): { well: Judged[]; push: Judged[]; no: Judged[] };
export function altered(id: string): boolean;
