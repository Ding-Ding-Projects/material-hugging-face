// Writes the list that AltStore reads, so that a new version shows up there by itself.
//   node iphone/scripts/source.mjs VERSION BUILD IPA DOWNLOAD_URL NOTES.md OLD.json OUT.json
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
const [version, buildVersion, ipa, downloadURL, notes, old, out] = process.argv.slice(2), here = new URL('..', import.meta.url).pathname;
const plist = readFileSync(`${here}App/Info.plist`, 'utf8'), privacy = Object.fromEntries([...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>\s*<string>([^<]+)<\/string>/g)].map((m) => [m[1], m[2]]));
const raw = 'https://raw.githubusercontent.com/Ding-Ding-Projects/material-hugging-face/iphone-source/', page = 'https://github.com/Ding-Ding-Projects/material-hugging-face';
const before = existsSync(old) ? JSON.parse(readFileSync(old, 'utf8')).apps[0].versions : [];
writeFileSync(out, `${JSON.stringify({
  name: 'Material Hugging Face', subtitle: 'HF Control for iPhone', iconURL: `${raw}icon.png`, website: page, tintColor: '#2155CD', featuredApps: ['io.github.ding-ding-projects.webcontrol'],
  apps: [{
    name: 'HF Control', bundleIdentifier: 'io.github.ding-ding-projects.webcontrol', developerName: 'Ding-Ding-Projects', subtitle: 'Your computers, from your iPhone', localizedDescription: 'Opens the web control page of Material Hugging Face on your own computer: chats, downloads, model servers and coding agents. It compares the code of the certificate once and then talks to nothing else.', iconURL: `${raw}icon.png`, tintColor: '#2155CD', category: 'developer',
    versions: [{ version, buildVersion, date: new Date().toISOString().slice(0, 19) + 'Z', localizedDescription: readFileSync(notes, 'utf8').trim(), downloadURL, size: statSync(ipa).size, minOSVersion: '17.0' }, ...before.filter((v) => v.version !== version)].slice(0, 20),
    appPermissions: { entitlements: [], privacy },
  }], news: [],
}, null, 2)}\n`);
