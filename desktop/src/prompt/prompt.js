// The window where a token is typed. It talks only to the main process.
(async () => {
  const get = (id) => document.getElementById(id);
  const config = await window.tokenPrompt.config();
  if (!config) return;
  get('where').textContent = config.host;
  get('warning').hidden = config.canSave;
  get('kept').hidden = !config.canSave;
  get('found').hidden = !config.found;
  if (config.found) get('found').title = config.found;
  const token = get('token');
  token.focus();
  const send = async (values) => {
    get('error').textContent = '';
    for (const b of document.querySelectorAll('button')) b.disabled = true;
    get('submit').textContent = 'Checking…';
    const r = await window.tokenPrompt.submit(values);
    if (r.ok) return; // the main process closes this window
    for (const b of document.querySelectorAll('button')) b.disabled = false;
    get('submit').textContent = 'Add account';
    get('error').textContent = r.error;
    token.select();
  };
  get('form').addEventListener('submit', (e) => { e.preventDefault(); void send({ token: token.value }); });
  get('found').addEventListener('click', () => void send({ found: true }));
  get('get').addEventListener('click', () => window.tokenPrompt.page());
  get('cancel').addEventListener('click', () => window.tokenPrompt.cancel());
  addEventListener('keydown', (e) => { if (e.key === 'Escape') window.tokenPrompt.cancel(); });
})();
