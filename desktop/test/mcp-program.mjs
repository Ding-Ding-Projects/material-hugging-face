// A tiny tool server for tests: it adds two numbers and tells which environment it was given.
import { createInterface } from 'node:readline';
const say = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
process.stdout.write('this line is not JSON and must be skipped\n');
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.method === 'initialize') say({ id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'adder' } } });
  if (m.method === 'tools/list') say({ id: m.id, result: m.params.cursor ? { tools: [{ name: 'env', description: 'Names in the environment', inputSchema: { type: 'object' } }] } : { tools: [{ name: 'add', description: 'Adds', inputSchema: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } }, annotations: { readOnlyHint: true } }], nextCursor: '2' } });
  if (m.method === 'tools/call') {
    if (m.params.name === 'env') say({ id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(process.env) }] } });
    else if (m.params.arguments.a === 'crash') process.exit(3);
    else say({ id: m.id, result: { content: [{ type: 'text', text: String(m.params.arguments.a + m.params.arguments.b) }] } });
  }
});
