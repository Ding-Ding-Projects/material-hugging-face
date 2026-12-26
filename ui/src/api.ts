// What a failed request looks like everywhere in the app: a status, a plain message and, when the
// Hub sent them, the request id and how long to wait.
export class ApiError extends Error {
  constructor(message: string, readonly status = 0, readonly extra: { code?: string; requestId?: string; retryAfter?: number; needs?: 'token' | 'terms' | 'access' | 'network' | 'offline' } = {}) { super(message); this.name = 'ApiError'; }
}
