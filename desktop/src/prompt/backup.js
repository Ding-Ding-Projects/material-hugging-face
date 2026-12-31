// The window for a Docker Hub sign-in and for the password of a backup. It talks only to the main process.
(async () => {
  const get = (id) => document.getElementById(id);
  const config = await window.tokenPrompt.config();
  if (!config) return;
  const t = (en, yue) => (config.yue ? yue : en);
  document.documentElement.lang = config.yue ? 'zh-HK' : 'en';
  const text = {
    signin: {
      title: t('Sign in to Docker Hub', '登入 Docker Hub'), go: t('Sign in', '登入'), help: t('Get a token', '攞權杖'),
      about: t('Your user name, and an access token that may read and write. It is checked with Docker Hub, encrypted by this computer and never shown again.', '你嘅用戶名，同一個可以讀寫嘅存取權杖。會同 Docker Hub 核對，再由呢部電腦加密，之後唔會再顯示。'),
      fields: [['user', t('Docker Hub user name', 'Docker Hub 用戶名'), 'text'], ['token', t('Access token', '存取權杖'), 'password']],
      hint: t('Make the token at Docker, under Account settings, Personal access tokens, with “Read & Write”.', '喺 Docker 嘅 Account settings、Personal access tokens 度整，揀「Read & Write」。'),
    },
    new: {
      title: t('Pick a password for this backup', '為呢個備份揀個密碼'), go: t('Lock and back up', '上鎖同備份'), help: t('Make one for me', '幫我整一個'),
      about: t(`“${config.name}” is locked with it on this computer before anything is sent.`, `「${config.name}」會喺呢部電腦用佢鎖好先至送出去。`),
      warn: t('Nobody can bring this password back, not this app and not Docker. Without it the backup is lost. Keep it somewhere safe now.', '冇人可以搵返呢個密碼，呢個應用程式同 Docker 都唔得。冇咗佢，個備份就冇咗。而家就收好佢。'),
      fields: [['password', t('Password', '密碼'), 'password'], ['again', t('The same password again', '再打一次同一個密碼'), 'password']],
      hint: t('At least 12 characters. Anyone can fetch the locked parts and try passwords on them, so a long one matters.', '最少 12 個字。任何人都可以攞到鎖咗嘅部分嚟試密碼，所以長啲好緊要。'),
    },
    key: {
      title: t(`Add the key of ${config.name}`, `加入 ${config.name} 嘅金鑰`), go: t('Add', '加入'),
      about: t('It goes straight to the agent, which keeps it in its own place. This app does not keep it.', '金鑰會直接交俾個助手，由佢自己保管。呢個應用程式唔會留低。'),
      fields: [['key', t('Key', '金鑰'), 'password']], hint: t('Using it can cost money at the company it belongs to.', '用佢可能要俾錢嗰間公司。'),
    },
    code: {
      title: t(`The code from ${config.name}`, `${config.name} 俾你嘅代碼`), go: t('Go on', '繼續'),
      about: t('The page in your browser shows it after you signed in. It works once.', '喺瀏覽器登入之後，嗰版會顯示代碼。淨係用得一次。'),
      fields: [['key', t('Code', '代碼'), 'text']], hint: t('Only type a code from a sign-in that you started here.', '淨係輸入你喺度開始嘅登入嘅代碼。'),
    },
    open: {
      title: t('The password of this backup', '呢個備份嘅密碼'), go: t('Open', '打開'),
      about: config.name ? t(`The one you picked for “${config.name}”.`, `你為「${config.name}」揀嗰個。`) : t('The one you picked when the backup was made.', '你整備份嗰陣揀嗰個。'),
      fields: [['password', t('Password', '密碼'), 'password']], hint: t('It is used on this computer only, and it is not kept.', '淨係喺呢部電腦用，唔會儲存。'),
    },
  }[config.mode];
  document.title = text.title; get('title').textContent = text.title; get('about').textContent = text.about; get('hint').textContent = text.hint;
  get('cancel').textContent = t('Cancel', '取消'); get('submit').textContent = text.go;
  const warn = text.warn ?? (config.mode === 'signin' && !config.canSave ? t('This computer has no safe place for secrets, so the sign-in is kept only until the app closes.', '呢部電腦冇安全地方放秘密，所以登入淨係留到應用程式關閉。') : '');
  get('warning').textContent = warn; get('warning').hidden = !warn;
  get('help').textContent = text.help ?? ''; get('help').hidden = !text.help;
  const inputs = {};
  for (const [id, name, type] of text.fields) {
    const label = document.createElement('label'), box = document.createElement('span'), input = document.createElement('input');
    label.htmlFor = id; label.textContent = name; box.className = 'field';
    Object.assign(input, { id, name: id, type, autocomplete: 'off', spellcheck: false, autocapitalize: 'off', maxLength: 1000, required: true }); if (id === 'user' && config.user) input.value = config.user;
    box.append(input); inputs[id] = input;
    if (type === 'password') { const eye = document.createElement('button'); eye.type = 'button'; eye.className = 'text'; const say = () => { eye.textContent = input.type === 'password' ? t('Show', '顯示') : t('Hide', '收埋'); eye.setAttribute('aria-label', `${eye.textContent}: ${name}`); }; eye.addEventListener('click', () => { input.type = input.type === 'password' ? 'text' : 'password'; say(); }); say(); box.append(eye); }
    get('fields').append(label, box);
  }
  (Object.values(inputs).find((i) => !i.value) ?? Object.values(inputs)[0]).focus();
  const busy = (on) => { for (const b of document.querySelectorAll('button')) b.disabled = on; get('submit').textContent = on ? t('One moment…', '等一等…') : text.go; };
  get('form').addEventListener('submit', async (e) => {
    e.preventDefault(); get('error').textContent = '';
    const v = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
    if (inputs.again && v.password !== v.again) { get('error').textContent = t('The two passwords are not the same.', '兩個密碼唔一樣。'); inputs.again.select(); return; }
    busy(true); const r = await window.tokenPrompt.submit(v);
    if (r.ok) return; // the main process closes this window
    busy(false); get('error').textContent = (config.yue && config.words?.[r.error]) || r.error; (inputs.password ?? inputs.token ?? inputs.key).select();
  });
  get('help').addEventListener('click', () => {
    if (config.mode === 'signin') { window.tokenPrompt.page(); return; }
    // 5 groups of 5 letters and digits that are hard to mix up: about 120 bits.
    const from = 'abcdefghjkmnpqrstuvwxyz23456789', out = []; while (out.length < 25) { const n = crypto.getRandomValues(new Uint8Array(1))[0]; if (n < 248) out.push(from[n % 31]); }
    const made = out.join('').replace(/(.{5})(?=.)/g, '$1-'); for (const i of [inputs.password, inputs.again]) { i.value = made; i.type = 'text'; }
    get('hint').textContent = t('Write it down or put it in your password manager before you go on.', '繼續之前，抄低佢或者放入密碼管理工具。'); inputs.password.select();
  });
  get('cancel').addEventListener('click', () => window.tokenPrompt.cancel());
  addEventListener('keydown', (e) => { if (e.key === 'Escape') window.tokenPrompt.cancel(); });
})();
