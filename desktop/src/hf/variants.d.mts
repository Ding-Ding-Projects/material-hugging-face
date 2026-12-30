export interface Variant { id: string; kind: string; quant: string; files: string[]; first: string; size: number; near: { path: string; size: number }[]; helper?: boolean }
export function quantOf(path: string): string;
export function bitsOf(quant: string): number;
export function variants(files: { path: string; size?: number }[]): Variant[];
export function whole(v: Variant): boolean;
export function pick(list: Variant[], room?: number): Variant | undefined;
export function sizeOf(name: string): { text: string; number: number; before: string; after: string } | undefined;
export function siblings(id: string, ids: string[]): { id: string; size: string; number: number }[];
export function isHelper(path: string): boolean;
