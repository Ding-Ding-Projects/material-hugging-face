// Turns an address on huggingface.co into a link the app answers. Anything else gives nothing.
const NOT_REPOSITORIES = new Set(['settings', 'docs', 'papers', 'models', 'datasets', 'spaces', 'collections', 'organizations', 'join', 'login', 'pricing', 'blog', 'posts', 'chat', 'new', 'tasks', 'learn', 'api', 'inference', 'inference-endpoints', 'enterprise', 'notifications', 'front', 'terms-of-service', 'privacy', 'huggingface.js', 'storage', 'jobs', 'changelog']);

export function linkFor(address) {
  let u;
  try { u = new URL(address); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'huggingface.co') return null;
  let parts;
  try { parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { return null; }
  const kind = { datasets: 'dataset', spaces: 'space' }[parts[0]];
  if (kind) parts.shift();
  const VIEWS = ['resolve', 'blob', 'raw', 'tree'];
  // A few old repositories have a name without an owner.
  const alone = parts.length === 1 || VIEWS.includes(parts[1]);
  if (!parts.length || (!kind && NOT_REPOSITORIES.has(parts[0])) || (alone && parts.length === 1 && kind)) return null;
  const repo = parts.splice(0, alone ? 1 : 2).join('/');
  if (!/^[A-Za-z0-9][\w.-]*(\/[A-Za-z0-9][\w.-]*)?$/.test(repo)) return null;
  const view = VIEWS.includes(parts[0]) ? parts.shift() : null;
  const q = new URLSearchParams({ type: kind ?? 'model', repo });
  if (view && parts.length) {
    // A pull request is a version of three parts.
    q.set('revision', parts[0] === 'refs' && parts.length > 2 ? parts.splice(0, 3).join('/') : parts.shift());
    if (view !== 'tree' && parts.length) q.set('path', parts.join('/'));
  }
  return { link: `material-hugging-face://download?${q}`, name: q.get('path') ?? repo, file: q.has('path') };
}
