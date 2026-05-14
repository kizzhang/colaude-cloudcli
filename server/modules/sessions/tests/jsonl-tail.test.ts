import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { tailJsonl, type JsonlChunk } from '@/modules/sessions/services/jsonl-tail.js';

async function withTempFile(content: string, run: (filePath: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), 'jsonl-tail-'));
  const filePath = path.join(dir, 'session.jsonl');
  await writeFile(filePath, content, 'utf-8');
  try { await run(filePath); }
  finally { await rm(dir, { recursive: true, force: true }); }
}

test('tailJsonl returns last N parsed entries with role + content + ts', async () => {
  const lines = [
    '{"type":"user","message":{"role":"user","content":"hello"},"timestamp":"2026-05-10T10:00:00Z"}',
    '{"type":"assistant","message":{"role":"assistant","content":"hi there"},"timestamp":"2026-05-10T10:00:05Z"}',
    '{"type":"user","message":{"role":"user","content":"thanks"},"timestamp":"2026-05-10T10:01:00Z"}',
  ].join('\n') + '\n';
  await withTempFile(lines, async (filePath) => {
    const chunks: JsonlChunk[] = await tailJsonl(filePath, 2);
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].role, 'assistant');
    assert.equal(chunks[1].role, 'user');
    assert.equal(chunks[1].content, 'thanks');
    assert.equal(chunks[1].ts, '2026-05-10T10:01:00Z');
  });
});

test('tailJsonl skips malformed lines silently', async () => {
  const lines = [
    'not json',
    '{"type":"user","message":{"role":"user","content":"ok"},"timestamp":"2026-05-10T10:00:00Z"}',
    '{broken',
  ].join('\n');
  await withTempFile(lines, async (filePath) => {
    const chunks = await tailJsonl(filePath, 10);
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0].content, 'ok');
  });
});

test('tailJsonl handles missing file as empty array', async () => {
  const chunks = await tailJsonl('/nonexistent/path/session.jsonl', 5);
  assert.deepEqual(chunks, []);
});

test('tailJsonl parses Codex-style {type:"message",role,content} entries', async () => {
  const lines = '{"type":"message","role":"assistant","content":"codex reply","timestamp":"2026-05-11T09:00:00Z"}\n';
  await withTempFile(lines, async (filePath) => {
    const chunks = await tailJsonl(filePath, 5);
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0].role, 'assistant');
    assert.equal(chunks[0].content, 'codex reply');
  });
});

test('tailJsonl parses Claude content array of {type,text} blocks', async () => {
  const line = JSON.stringify({
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'text', text: 'block one' }, { type: 'text', text: 'block two' }] },
    timestamp: '2026-05-10T11:00:00Z',
  }) + '\n';
  await withTempFile(line, async (filePath) => {
    const chunks = await tailJsonl(filePath, 5);
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0].role, 'assistant');
    assert.equal(chunks[0].content, 'block one block two');
    assert.equal(chunks[0].ts, '2026-05-10T11:00:00Z');
  });
});

test('tailJsonl filters non-text blocks from content array', async () => {
  const line = JSON.stringify({
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'tool_use', id: 'x' }, { type: 'text', text: 'after tool' }] },
    timestamp: '2026-05-10T11:00:00Z',
  }) + '\n';
  await withTempFile(line, async (filePath) => {
    const chunks = await tailJsonl(filePath, 5);
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0].content, 'after tool');
  });
});
