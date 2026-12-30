// Words of the workshop, and the words of the app that would be wrong on a web page.
import { HUB_COPY as APP } from '@app/hub/i18n';
export const HUB_COPY: Record<string, [string, string]> = {
  ...APP,
  'loading': ['Loading', '載入中'],
  'nav.home': ['Workshop', '工作室'], 'web.downloads': ['Downloads', '下載'], 'web.designs': ['Designs', '設計'], 'web.pictures': ['Pictures', '相'], 'web.status': ['Status', '狀態'], 'web.reset': ['Codex reset meter', 'Codex 重置計'], 'web.features': ['What is here', '呢度有乜'],
  'catalog.group.hub': ['The app', '個程式'], 'catalog.group.app': ['Help and settings', '說明同設定'],
  'confusion.title': ['Help with confusing parts', '搞唔清楚就嚟呢度'],
  'palette.placeholder': ['Search pages, tools, settings and actions', '搜尋頁面、工具、設定同動作'],
  'settings.section.connection': ['Start page', '首頁'],
  'web.set.start': ['Start page', '首頁'], 'web.set.start.help': ['The page with the pictures and the big download button.', '有圖同大下載掣嗰頁。'],
  'ob.welcome': ['Welcome to the workshop', '歡迎嚟到工作室'], 'ob.welcome.body': ['Tools, guides, designs and downloads, all in your browser. Four short steps make it yours.', '工具、教學、設計同下載，全部喺瀏覽器度用。四個短步驟就合你心水。'],
  'ob.account': ['No account needed', '唔使戶口'], 'ob.folder': ['The app itself', '個程式'],
  'confusion.about': ['What is running, what waits, and recent problems in plain words.', '行緊乜、等緊乜、最近衰咗乜，講人話。'],
  'confusion.q.node': ['Can I use Hugging Face here?', '呢度用唔用到 Hugging Face？'], 'confusion.a.node': ['No. Models, chat and downloads are in the app, which is on the Downloads page. Here are its tools and guides.', '唔得。模型、傾偈同下載喺個程式度，去「下載」攞。呢度有佢啲工具同教學。'],
  'confusion.q.grey': ['Why is a button grey?', '點解個掣灰咗？'], 'confusion.a.grey': ['Something has to happen first. The reason is written beside it.', '要做咗某樣嘢先。原因寫咗喺旁邊。'],
  'confusion.q.missing': ['Where did my work go?', '我啲嘢去咗邊？'], 'confusion.a.missing': ['It is kept in this browser on this device. Another browser, a private window or cleared website data starts empty. Export what you want to keep.', '佢存喺呢部機嘅呢個瀏覽器。第二個瀏覽器、私密視窗，或者清咗網站資料，都會由零開始。想留低嘅就匯出。'],
  'help.about': ['Every article opens without a connection once this page was open.', '開過呢頁之後，冇網絡都睇到所有文章。'], 'notices.about': ['Finished work and problems. Kept in this browser.', '做完嘅嘢同出過嘅問題，留喺呢個瀏覽器。'],
  'ob.done.body': ['Press Ctrl+Shift+F, or the magnifying glass, to search everything. The 🐤 tab helps when something is confusing.', '撳 Ctrl+Shift+F 或者放大鏡就可以搜尋所有嘢。搞唔清楚就去 🐤 分頁。'],
  'tour.nav.body': ['Every part of the workshop is in this list.', '工作室每個部分都喺呢度。'],
  'help.what.body': ['Material Hugging Face is a desktop app for Hugging Face. This workshop holds its guides, and tools that work in any browser.', 'Material Hugging Face 係 Hugging Face 嘅桌面程式。呢個工作室有佢嘅教學，仲有喺任何瀏覽器都用得嘅工具。'],
  'help.data.body': ['Versions, checks and changes are read from GitHub. What you make here stays in this browser.', '版本、檢查同改動由 GitHub 讀。你喺呢度整嘅嘢淨係留喺呢個瀏覽器。'],
};
