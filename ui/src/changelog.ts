// What changed, with the commit that made each change. A test checks every commit exists.
export type ChangeKind = 'added' | 'changed' | 'fixed' | 'security';
export interface Change { kind: ChangeKind; text: string; sha?: string }
export interface Release { version: string; date: string; items: Change[] }

export const REPOSITORY = 'https://github.com/Ding-Ding-Projects/material-hugging-face';

export const CHANGELOG: Release[] = [
  { version: '0.1.0', date: '2026-12-26', items: [
    { kind: 'added', text: 'Connections to Hugging Face: 144 actions, accounts with encrypted tokens, downloads that resume, uploads and the shared cache.', sha: 'c8f8b9117a6db9220a6353cdf45a640fa9864cb1' },
  ] },
];
