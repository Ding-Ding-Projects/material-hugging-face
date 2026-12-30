// A stand-in for a model that codes. It does what the person's text says, line by line:
//   run: <command>      write: <file> = <text>      ask: <question>      say: <words>      slow
// and it speaks both languages the agents use, so the real programs can be driven without a model.
import { createServer } from 'node:http';

const lines = (t) => String(t).split('\n').map((l) => /^\s*(run|write|say|ask|slow)\b:?\s*(.*)$/.exec(l)).filter(Boolean).map((m) => ({ do: m[1], what: m[2] }));
const text = (c) => (typeof c === 'string' ? c : (c ?? []).map((x) => x.text ?? '').join('\n'));
export async function fakeCoder({ port = 0 } = {}) {
  const heard = [];
  const server = createServer(async (q, s) => {
    let b = ''; for await (const c of q) b += c; const j = b ? JSON.parse(b) : {};
    if (!/\/(responses|chat\/completions)$/.test(q.url)) { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify({ data: [{ id: 'tea-coder' }] })); return; }
    const responses = q.url.endsWith('/responses'), all = responses ? j.input : j.messages, tools = (j.tools ?? []).map((t) => t.name ?? t.function?.name), has = (n) => tools.includes(n);
    const users = all.map((m, i) => [m, i]).filter(([m]) => m.role === 'user' && lines(text(m.content)).length), [last, at] = users.at(-1) ?? [undefined, all.length], steps = lines(text(last?.content)), done = all.slice(at + 1).filter((m) => (responses ? /call_output$/.test(m.type) : m.role === 'tool'));
    heard.push({ url: q.url, tools, model: j.model, key: q.headers.authorization, done: done.map((m) => text(m.output ?? m.content)) });
    const step = tools.length ? steps.filter((x) => !['say', 'slow'].includes(x.do))[done.length] : undefined, id = `c${heard.length}`; let call;
    if (step?.do === 'run') call = has('bash') ? ['bash', { command: step.what, description: 'A step' }] : has('exec_command') ? ['exec_command', { cmd: step.what }] : ['shell_command', { command: step.what }];
    if (step?.do === 'write') { const [, file, words] = /^(.*?) = (.*)$/.exec(step.what); call = has('write') ? ['write', { filePath: file, content: `${words}\n` }] : [has('exec_command') ? 'exec_command' : 'shell_command', { [has('exec_command') ? 'cmd' : 'command']: process.platform === 'win32' ? `apply_patch @'\n*** Begin Patch\n*** Add File: ${file}\n+${words}\n*** End Patch\n'@` : `apply_patch <<'EOF'\n*** Begin Patch\n*** Add File: ${file}\n+${words}\n*** End Patch\nEOF` }]; }
    if (step?.do === 'ask' && has('question')) call = ['question', { questions: [{ question: step.what, header: 'Tea', options: [{ label: 'Jasmine', description: 'Light' }, { label: 'Pu-erh', description: 'Dark' }] }] }];
    const words = tools.length ? steps.filter((x) => x.do === 'say').map((x) => x.what).join(' ') || 'All done.' : 'A tea title', slow = steps.some((x) => x.do === 'slow') && !call;
    s.writeHead(200, { 'content-type': 'text/event-stream' }); let gone = false; s.once('close', () => { gone = true; });
    const pieces = words.match(/.{1,6}/g) ?? [], wait = () => new Promise((r) => setTimeout(r, slow ? 400 : 5));
    if (responses) {
      const ev = (o) => s.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`), item = call ? { type: 'function_call', id: `f${id}`, call_id: id, name: call[0], arguments: JSON.stringify(call[1]) } : { type: 'message', id: `m${id}`, role: 'assistant', content: [{ type: 'output_text', text: words }] };
      ev({ type: 'response.created', response: { id } }); ev({ type: 'response.output_item.added', output_index: 0, item: call ? item : { ...item, content: [] } });
      if (!call) for (const delta of slow ? Array(60).fill('tea ') : pieces) { if (gone) return; ev({ type: 'response.output_text.delta', item_id: item.id, output_index: 0, content_index: 0, delta }); await wait(); }
      ev({ type: 'response.output_item.done', output_index: 0, item }); ev({ type: 'response.completed', response: { id, usage: { input_tokens: 100, output_tokens: 9, total_tokens: 109, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } } } }); s.end(); return;
    }
    const d = (delta, fin = null) => s.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: j.model, choices: [{ index: 0, delta, finish_reason: fin }] })}\n\n`);
    if (call) { d({ role: 'assistant', tool_calls: [{ index: 0, id, type: 'function', function: { name: call[0], arguments: JSON.stringify(call[1]) } }] }); d({}, 'tool_calls'); } else { for (const content of slow ? Array(60).fill('tea ') : pieces) { if (gone) return; d({ content }); await wait(); } d({}, 'stop'); }
    s.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: j.model, choices: [], usage: { prompt_tokens: 100, completion_tokens: 9, total_tokens: 109 } })}\n\n`); s.end('data: [DONE]\n\n');
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, heard, close: () => { server.closeAllConnections(); server.close(); } };
}
