// What the app that hosts this runs inside the container: one question in, one answer out, both
// through the pipe, so nothing of it stands in a list of running programs or in a log.
import { connect } from 'node:net';
let text = ''; for await (const c of process.stdin) text += c;
const s = connect(process.env.MHF_REMOTE_SOCKET ?? '/run/desk/desk.sock'); s.setEncoding('utf8'); let out = '';
s.on('error', () => { process.stdout.write(JSON.stringify({ ok: false, code: 'starting' })); }); s.on('data', (c) => { out += c; }); s.on('close', () => { process.stdout.write(out); }); s.write(`${text.trim()}\n`);
