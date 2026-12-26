export type Risk = 'read' | 'change' | 'share' | 'cost' | 'delete';
export interface OpParam { name: string; type: 'text' | 'int' | 'number' | 'bool' | 'list' | 'json' | 'map' | 'repo' | 'long' | 'date' | 'secret' | 'choice'; required: boolean; in: 'path' | 'query' | 'body'; options?: string[]; value?: string; help?: string }
export interface Op { id: string; group: string; method: string; path: string; title: string; titleYue: string; params: OpParam[]; risk: Risk; auth: boolean; host: string; as: 'json' | 'text'; paged: boolean; note?: string; form: boolean; fixed?: Record<string, unknown>; whole?: string }
export const OPS: Op[];
export const GROUPS: Record<string, [string, string]>;
export function byId(id: string): Op | undefined;
