// A plain window for scripts/remote-check.mjs, for a computer without a browser to try with.
const { app, BrowserWindow } = require('electron'); let n = 0;
app.on('window-all-closed', () => {}); app.on('certificate-error', (e, _w, _u, _x, _c, yes) => { e.preventDefault(); yes(true); });
globalThis.openWindow = (o) => { const w = new BrowserWindow({ width: o.width, height: o.height, frame: false, useContentSize: true, webPreferences: { partition: `p${++n}` } }); void w.loadURL('about:blank'); };
