import * as MORE from './more.mjs';
// Every word on the page, in English and in Hong Kong Cantonese.
export const LANGS = [
  { id: 'en', tag: 'en', name: 'English', also: 'English', path: '' },
  { id: 'yue', tag: 'yue-Hant-HK', name: '廣東話', also: 'Hong Kong Cantonese', path: 'yue/' },
];

const en = {
  title: 'Material Hugging Face, a desktop app for Hugging Face',
  description: 'Models, datasets, Spaces, chat, jobs and settings of Hugging Face in one free desktop app for Windows and Linux.',
  skip: 'Skip to the page',
  name: 'Material Hugging Face',
  navWhat: 'What it does', navGet: 'Get it', navDesigns: 'Designs', navAsk: 'Questions',
  menu: 'Menu', options: 'Page options', close: 'Close',
  h1: 'Hugging\u00a0Face, in a window of its own',
  lead: 'Models, datasets, Spaces, chat, jobs and settings, together in one free desktop app for Windows and Linux.',
  dlWin: 'Download for Windows', dlLinux: 'Download for Linux', allDl: 'All downloads',
  meta: 'Version {v}, {size}, from {date}',
  phone: 'The app runs on a computer. From a phone, send yourself this page and open it there.',
  mac: 'There is no version for Mac. The app runs on Windows and Linux.',
  share: 'Send this page', copied: 'Copied',
  independent: 'An independent app. It is not made by Hugging Face.',

  demoTitle: 'Chat', demoModel: 'Example model', demoWhere: 'On this computer',
  demoNote: 'An example with answers written beforehand. Pick a question.',
  demoYou: 'You', demoAgain: 'Start again',
  demo: [
    { q: 'What does 4-bit mean?', a: 'Each number inside the model is stored in 4 bits instead of 16. A model with 8 billion numbers shrinks from about 16 GB to about 4 GB, and answers a little less exactly.' },
    { q: 'What fits in 8 GB of memory?', a: 'As a rule, a model with 7 or 8 billion parameters at 4-bit. It takes about 5 GB, and the rest is room for the conversation.' },
    { q: 'Write a haiku about a ferry', a: 'Night ferry crossing,\nneon folds into the waves,\nthe harbour hums on.' },
  ],

  whatH: 'What you can do in it',
  whatP: 'Pick one. You see the design of that screen, so its names and numbers are examples.',
  openDesign: 'Open this design',
  features: [
    { id: 'Main', icon: 'chat', t: 'Chat', d: 'Several chats answer at once, and your next message waits in line. Compare up to six models side by side, or go back to an earlier version of any message.' },
    { id: 'Models', icon: 'hub', t: 'Find models and datasets', d: 'Search models, datasets, Spaces, papers and collections. Read their cards, files, history and discussions without leaving the window.' },
    { id: 'DataStudio', icon: 'data', t: 'Look inside a dataset', d: 'Page through the rows, search and filter them, and see each column as a chart.' },
    { id: 'MediaStudio', icon: 'image', t: 'Pictures, speech and text', d: 'There is a form for each task, from making pictures and speech to translation.' },
    { id: 'LocalRun', icon: 'local', t: 'Run models on your computer', d: 'Downloads pause, resume and check themselves. Then chat through Ollama, LM Studio or llama.cpp, with no internet if you like.' },
    { id: 'Jobs', icon: 'compute', t: 'Jobs and endpoints', d: 'Start jobs, schedules, endpoints and buckets. The price is shown before anything starts.' },
    { id: 'Upload', icon: 'up', t: 'Publish your own', d: 'Make a repository, upload to it, open a pull request or gather things in a collection.' },
    { id: 'TrainWizard', icon: 'train', t: 'Train and test', d: 'Teach a model by one of nine methods and watch the curve live. Mix or shrink models, and test them with your own questions.' },
    { id: 'Organization', icon: 'user2', t: 'Run an organization', d: 'Members, resource groups, rules, tokens, the log and the spending, each on its own page.' },
    { id: 'Commands', icon: 'term', t: 'Every command and action', d: 'A form for each of the 168 commands of hf and each of the 170 documented actions. Run it here or copy the line.' },
    { id: 'ToolsHub', icon: 'tools', t: 'Tools that came along', d: 'A file converter, a web app builder, an installer maker, and a page that connects Claude and Codex to the model you choose.' },
    { id: 'PlainChat', icon: 'speed', t: 'A plain look', d: 'One setting swaps everything for ordinary controls and uses less memory. All the features stay.' },
  ],

  getH: 'Get it',
  getP: 'The app is free. Every file here comes from the project’s releases on GitHub.',
  version: 'Version', newest: 'Newest', findVersion: 'Find a version',
  files: {
    online: { t: 'Windows, online installer', d: 'One small file, one click. It fetches the newest version, so it needs the internet.', icon: 'down' },
    setup: { t: 'Windows, offline installer', d: 'Everything in one file. It works without the internet and keeps itself up to date.', icon: 'down' },
    portable: { t: 'Windows, portable', d: 'One file that installs nothing.', icon: 'box' },
    deb: { t: 'Debian and Ubuntu', d: 'A .deb package.', icon: 'cube' },
    appimage: { t: 'Any Linux', d: 'An AppImage. Mark it as executable, then open it.', icon: 'rocket' },
    tar: { t: 'Linux, portable', d: 'Unpack it and run it from the folder.', icon: 'folder' },
    ext: { t: 'Browser add-on', d: 'Hands downloads on huggingface.co over to the app.', icon: 'puzzle' },
  },
  download: 'Download', unsigned: 'The files are not signed, so Windows may say that the publisher is unknown. Every file is for 64-bit Intel and AMD processors.',
  sumsWin: 'Checksums for Windows', sumsLinux: 'Checksums for Linux', releases: 'All releases on GitHub',
  notInVersion: 'This version has no such file',
  oneH: 'Or with one command', oneP: 'It asks a few questions, fetches the newest version, checks it and starts it.',
  windows: 'Windows', linux: 'Linux', copy: 'Copy', shellWin: 'In PowerShell', shellLinux: 'In a terminal',
  offline: 'GitHub did not answer, so this list may miss the newest version.',

  desH: 'Every screen, as a design',
  desP: 'All {n} designs are kept on this page. Open one to look around in it. Names, prices and numbers inside are examples.',
  desSearch: 'Search the designs', desGroup: 'Group', allGroups: 'All groups', findGroup: 'Find a group',
  desMore: 'Show more', desCount: '{n} designs', desCount1: '1 design', desNone: 'No design matches. Try another word or group.',
  regex: 'Use a pattern', badRegex: 'This pattern is not finished yet',
  matches: '{n} choices', matches1: '1 choice', noMatch: 'Nothing matches',
  prev: 'Previous design', next: 'Next design', wide: 'Wide', narrow: 'Narrow', width: 'Width of the design', design: 'Design',

  askH: 'Questions',
  asks: [
    { q: 'What does it cost?', a: 'The app costs nothing. It is open source under the MIT licence with additional terms. Models that run at Hugging Face can cost money after the free use of your account.' },
    { q: 'Has it been tested?', a: 'Automatic tests run against a made-up Hub, and a separate check reads public pages of the real one. Actions that need an account, cost money or change something have only run against the made-up Hub so far.' },
  ],

  footP: 'Material Hugging Face is an independent app and is not made by Hugging Face.',
  source: 'Source code', licence: 'Licence', report: 'Report a problem',
  privacy: 'This page sets no cookies. It asks GitHub which version is newest.',

  theme: 'Colours', system: 'As the system', light: 'Light', dark: 'Dark',
  language: 'Language', findLang: 'Find a language',
  plain: 'Plain look', plainD: 'Ordinary controls, no pictures and no movement. Uses less memory.', plainOff: 'Back to the modern look',
  started: 'Your download is starting', startedD: '{file}, {size}',
  cCopyText: 'Copy', cOpen: 'Open in a new tab', cCopyLink: 'Copy the link', cPart: 'Copy a link to this part', cFind: 'Search the designs', toDark: 'Dark colours', toLight: 'Light colours', top: 'Back to the top',
};

const yue = {
  title: 'Material Hugging Face，Hugging Face 電腦程式',
  description: 'Hugging Face 嘅模型、數據集、Spaces、傾偈、工作同設定，一個免費電腦程式搞掂，Windows 同 Linux 都用得。',
  skip: '跳去內容',
  name: 'Material Hugging Face',
  navWhat: '做到啲乜', navGet: '下載', navDesigns: '設計圖', navAsk: '問題',
  menu: '選單', options: '版面選項', close: '關閉',
  h1: 'Hugging\u00a0Face，有返個自己嘅視窗',
  lead: '模型、數據集、Spaces、傾偈、工作同設定，全部喺一個免費電腦程式入面。Windows 同 Linux 都用得。',
  dlWin: '下載 Windows 版', dlLinux: '下載 Linux 版', allDl: '所有下載',
  meta: '版本 {v}，{size}，{date}',
  phone: '呢個程式要喺電腦行。用緊手機嘅話，將呢版傳俾自己，再喺電腦打開。',
  mac: '冇 Mac 版。呢個程式喺 Windows 同 Linux 行。',
  share: '傳送呢版', copied: '複製咗',
  independent: '獨立程式，唔係 Hugging Face 整嘅。',

  demoTitle: '傾偈', demoModel: '示範模型', demoWhere: '喺呢部電腦',
  demoNote: '呢個係示範，答案一早寫好。揀條問題試下。',
  demoYou: '你', demoAgain: '由頭嚟過',
  demo: [
    { q: '4-bit 係咩意思？', a: '模型入面每個數字用 4 個位元儲存，唔係 16 個。有 80 億個數字嘅模型，會由大約 16 GB 縮到大約 4 GB，答案會冇咁準少少。' },
    { q: '8 GB 記憶體行到咩模型？', a: '一般嚟講，係 70 至 80 億參數、4-bit 嘅模型。佢大約用 5 GB，剩低嘅留俾對話用。' },
    { q: '寫首關於渡輪嘅短詩', a: '夜渡輪過海，\n霓虹摺入浪花裏，\n海港仲哼住歌。' },
  ],

  whatH: '入面做到啲乜',
  whatP: '揀一樣嚟睇。你見到嘅係嗰個畫面嘅設計圖，所以入面嘅名同數字都係例子。',
  openDesign: '打開呢張設計圖',
  features: [
    { id: 'Main', t: '傾偈', d: '幾個對話可以同時答，你下一句會排隊等。最多六個模型並排比較，每句說話都可以返去舊版本。' },
    { id: 'Models', t: '搵模型同數據集', d: '搵模型、數據集、Spaces、論文同收藏。介紹、檔案、歷史同討論，唔使離開視窗就睇到。' },
    { id: 'DataStudio', t: '睇數據集入面', d: '一版一版睇啲資料，搜尋同篩選，每一欄仲可以睇圖表。' },
    { id: 'MediaStudio', t: '圖片、語音同文字', d: '每種工作都有張表格，由整圖、讀聲到翻譯都有。' },
    { id: 'LocalRun', t: '喺自己電腦行模型', d: '下載可以暫停、繼續，仲會自己核對。之後用 Ollama、LM Studio 或者 llama.cpp 傾偈，冇網絡都得。' },
    { id: 'Jobs', t: '工作同端點', d: '開工作、排程、端點同儲存桶。開始之前會先俾你睇價錢。' },
    { id: 'Upload', t: '發佈你自己嘅', d: '開倉庫、上載、開合併請求，或者將啲嘢收埋喺一個收藏。' },
    { id: 'TrainWizard', t: '訓練同測試', d: '有九種方法教模型，仲可以即時睇住條曲線。又可以混合、縮細模型，用你自己嘅問題測試。' },
    { id: 'Organization', t: '管理機構', d: '成員、資源組、規則、token、紀錄同開支，每樣都有自己一版。' },
    { id: 'Commands', t: '每個指令同動作', d: 'hf 嘅 168 個指令同 170 個有文件嘅動作，每個都有張表格。喺度行，或者複製條指令。' },
    { id: 'ToolsHub', t: '附送嘅工具', d: '檔案轉換、網頁程式製作、安裝檔製作，仲有一版可以將 Claude 同 Codex 接駁去你揀嘅模型。' },
    { id: 'PlainChat', t: '樸素外觀', d: '一個設定就全部轉做普通控制項，用少啲記憶體。功能一樣都冇少。' },
  ],

  getH: '下載',
  getP: '程式係免費嘅。呢度每個檔案都嚟自 GitHub 上面嘅發佈。',
  version: '版本', newest: '最新', findVersion: '搵版本',
  files: {
    online: { t: 'Windows 網上安裝', d: '一個細檔案，撳一下。會自己攞最新版本，所以要有網絡。' },
    setup: { t: 'Windows 離線安裝', d: '一個檔案齊晒，冇網絡都裝到，之後會自己更新。' },
    portable: { t: 'Windows 免安裝版', d: '一個檔案，唔使安裝。' },
    deb: { t: 'Debian 同 Ubuntu', d: '.deb 套件。' },
    appimage: { t: '任何 Linux', d: 'AppImage。設定做可執行，再打開。' },
    tar: { t: 'Linux 免安裝版', d: '解壓之後喺資料夾度行。' },
    ext: { t: '瀏覽器附加元件', d: '將 huggingface.co 嘅下載交俾程式做。' },
  },
  download: '下載', unsigned: '啲檔案冇簽署，所以 Windows 可能會話發行者不明。全部檔案都係俾 64 位元 Intel 同 AMD 處理器用。',
  sumsWin: 'Windows 核對碼', sumsLinux: 'Linux 核對碼', releases: 'GitHub 上面所有發佈',
  notInVersion: '呢個版本冇呢個檔案',
  oneH: '或者用一句指令', oneP: '佢會問你幾條問題，攞最新版本、核對，然後打開。',
  windows: 'Windows', linux: 'Linux', copy: '複製', shellWin: '喺 PowerShell', shellLinux: '喺終端機',
  offline: 'GitHub 冇回應，所以呢個清單可能少咗最新版本。',

  desH: '每個畫面都有設計圖',
  desP: '全部 {n} 張設計圖都放喺呢版。打開一張慢慢睇。入面嘅名、價錢同數字都係例子。',
  desSearch: '搵設計圖', desGroup: '組別', allGroups: '所有組別', findGroup: '搵組別',
  desMore: '睇多啲', desCount: '{n} 張設計圖', desCount1: '1 張設計圖', desNone: '搵唔到。試下第二個字或者組別。',
  regex: '用規則式', badRegex: '呢條規則式未完成',
  matches: '{n} 個選擇', matches1: '1 個選擇', noMatch: '搵唔到',
  prev: '上一張', next: '下一張', wide: '闊', narrow: '窄', width: '設計圖闊度', design: '設計圖',

  askH: '問題',
  asks: [
    { q: '要幾多錢？', a: '程式唔使錢。佢係開放原始碼，用 MIT 授權加附加條款。喺 Hugging Face 行嘅模型，用晒帳戶嘅免費用量之後可能要俾錢。' },
    { q: '有冇測試過？', a: '自動測試會對住一個虛構嘅 Hub 行，另外有個檢查會讀真 Hub 嘅公開版面。要用帳戶、要俾錢或者會改嘢嘅動作，暫時淨係喺虛構嘅 Hub 試過。' },
  ],

  footP: 'Material Hugging Face 係獨立程式，唔係 Hugging Face 整嘅。',
  source: '原始碼', licence: '授權條款', report: '報告問題',
  privacy: '呢版唔用 cookie，只會問 GitHub 邊個版本最新。',

  theme: '顏色', system: '跟系統', light: '淺色', dark: '深色',
  language: '語言', findLang: '搵語言',
  plain: '樸素外觀', plainD: '普通控制項，冇圖，冇動畫，用少啲記憶體。', plainOff: '返去現代外觀',
  started: '開始下載喇', startedD: '{file}，{size}',
  cCopyText: '複製', cOpen: '喺新分頁打開', cCopyLink: '複製連結', cPart: '複製呢部分嘅連結', cFind: '搵設計圖', toDark: '深色', toLight: '淺色', top: '返去最頂',
};
yue.features = yue.features.map((f, i) => ({ ...en.features[i], ...f }));
for (const k of Object.keys(yue.files)) yue.files[k] = { ...en.files[k], ...yue.files[k] };

// Group names and screen names of the designs. English comes from design/canvas.json.
export const GROUPS_YUE = {
  Hub: 'Hub', Chat: '傾偈', Look: '外觀', Repositories: '倉庫', Spaces: 'Spaces', Inference: '推理', 'Jobs and storage': '工作同儲存', 'This PC': '呢部電腦', Training: '訓練', Evaluation: '評測', Agents: '代理', Account: '帳戶', 'App features': '程式功能', 'Built-in tools': '內置工具', 'Plain mode': '樸素模式', 'Small windows': '細視窗', 'This page': '呢個網頁',
};
Object.assign(en, MORE.en); Object.assign(yue, MORE.yue);
export const T = { en, yue };
export const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
