export const USERNAME: RegExp;
export const LEAST: number;
export const MOST: number;
export function plain(name: unknown): string;
export function strength(word: unknown, name?: string): number;
export function refuse(name: unknown, word: unknown): 'username' | 'short' | 'long' | 'easy' | undefined;
