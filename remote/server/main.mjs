// Starts the server inside the container.
import { createRemote } from './app.mjs';
const log = (t) => console.log(`${new Date().toISOString()} ${t}`);
const remote = await createRemote({ dir: process.env.MHF_REMOTE_DATA ?? '/data', web: new URL('../web', import.meta.url).pathname, socket: process.env.MHF_REMOTE_SOCKET ?? '/run/desk/desk.sock', version: process.env.MHF_REMOTE_VERSION ?? '', log });
await remote.listen();
log('Ready.');
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { remote.close().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
