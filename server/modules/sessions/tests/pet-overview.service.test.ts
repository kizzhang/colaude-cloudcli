import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { composePetOverview, type SessionRecord } from '@/modules/sessions/services/pet-overview.service.js';

async function writeJsonl(filePath: string, lines: string[]): Promise<void> {
  await writeFile(filePath, lines.join('\n') + '\n', 'utf-8');
}

test('composePetOverview marks unread when last entry is assistant', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-overview-'));
  const jsonlPath = path.join(dir, 'a.jsonl');
  await writeJsonl(jsonlPath, [
    '{"message":{"role":"user","content":"hi"},"timestamp":"2026-05-10T10:00:00Z"}',
    '{"message":{"role":"assistant","content":"hello there"},"timestamp":"2026-05-10T10:00:05Z"}',
  ]);

  const session: SessionRecord = {
    sessionId: 's1',
    provider: 'claude',
    projectPath: '/Users/x/proj',
    displayTitle: 'demo',
    updatedAt: '2026-05-10T10:00:05Z',
    jsonlPath,
  };
  const now = new Date('2026-05-10T10:00:10Z');
  const overview = await composePetOverview([session], now);

  assert.equal(overview.providers.claude.unread, 1);
  assert.equal(overview.recent.length, 1);
  assert.equal(overview.recent[0].unread, true);
  assert.equal(overview.recent[0].lastSnippet, 'hello there');
  assert.equal(overview.recent[0].isRunning, true);

  await rm(dir, { recursive: true, force: true });
});

test('composePetOverview puts session ≥3d old into stale[]', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-overview-'));
  const jsonlPath = path.join(dir, 'b.jsonl');
  await writeJsonl(jsonlPath, [
    '{"message":{"role":"user","content":"old"},"timestamp":"2026-05-01T00:00:00Z"}',
  ]);

  const session: SessionRecord = {
    sessionId: 's2', provider: 'codex', projectPath: '/p', displayTitle: 'old',
    updatedAt: '2026-05-01T00:00:00Z', jsonlPath,
  };
  const now = new Date('2026-05-10T00:00:00Z');
  const overview = await composePetOverview([session], now);

  assert.equal(overview.stale.length, 1);
  assert.equal(overview.recent.length, 0);
  assert.equal(overview.stale[0].sessionId, 's2');

  await rm(dir, { recursive: true, force: true });
});

test('composePetOverview counts running per provider', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-overview-'));
  const jsonlA = path.join(dir, 'a.jsonl');
  const jsonlB = path.join(dir, 'b.jsonl');
  await writeJsonl(jsonlA, ['{"message":{"role":"user","content":"x"},"timestamp":"2026-05-10T10:00:00Z"}']);
  await writeJsonl(jsonlB, ['{"message":{"role":"user","content":"y"},"timestamp":"2026-05-10T10:00:00Z"}']);

  const sessions: SessionRecord[] = [
    { sessionId: 'a', provider: 'claude', projectPath: '/p', displayTitle: 'a', updatedAt: '2026-05-10T10:00:00Z', jsonlPath: jsonlA },
    { sessionId: 'b', provider: 'codex',  projectPath: '/p', displayTitle: 'b', updatedAt: '2026-05-10T10:00:00Z', jsonlPath: jsonlB },
  ];
  const now = new Date('2026-05-10T10:00:30Z');
  const overview = await composePetOverview(sessions, now);

  assert.equal(overview.providers.claude.running, 1);
  assert.equal(overview.providers.codex.running, 1);

  await rm(dir, { recursive: true, force: true });
});

test('composePetOverview tolerates missing jsonl', async () => {
  const session: SessionRecord = {
    sessionId: 's3', provider: 'claude', projectPath: '/p', displayTitle: 'missing',
    updatedAt: '2026-05-10T10:00:00Z', jsonlPath: '/nonexistent.jsonl',
  };
  const overview = await composePetOverview([session], new Date('2026-05-10T10:01:00Z'));
  assert.equal(overview.recent.length, 1);
  assert.equal(overview.recent[0].unread, false);
  assert.equal(overview.recent[0].isRunning, false);
  assert.equal(overview.recent[0].lastSnippet, '');
});

test('composePetOverview sets inActiveIndex=true for codex session present in session_index.jsonl', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-overview-idx-'));
  const jsonlPath = path.join(dir, 'rollout.jsonl');
  await writeJsonl(jsonlPath, [
    '{"type":"user","message":{"role":"user","content":"hi codex"},"timestamp":"2026-05-10T10:00:00Z"}',
  ]);
  const indexPath = path.join(dir, 'session_index.jsonl');
  await writeJsonl(indexPath, [
    '{"id":"019db557-b60f-7273-82b0-512f66007da4","thread_name":"x","updated_at":"2026-05-10T10:00:00Z"}',
  ]);

  const session: SessionRecord = {
    sessionId: '019db557-b60f-7273-82b0-512f66007da4',
    provider: 'codex', projectPath: '/p', displayTitle: 'in-index',
    updatedAt: '2026-05-10T10:00:00Z', jsonlPath,
  };
  const overview = await composePetOverview([session], new Date('2026-05-10T10:00:10Z'), { codexIndexPath: indexPath });

  assert.equal(overview.recent.length, 1);
  assert.equal(overview.recent[0].inActiveIndex, true);
  await rm(dir, { recursive: true, force: true });
});

test('composePetOverview sets inActiveIndex=false for codex session missing from session_index.jsonl', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-overview-idx-miss-'));
  const jsonlPath = path.join(dir, 'rollout.jsonl');
  await writeJsonl(jsonlPath, [
    '{"type":"user","message":{"role":"user","content":"hi codex"},"timestamp":"2026-05-10T10:00:00Z"}',
  ]);
  const indexPath = path.join(dir, 'session_index.jsonl');
  await writeJsonl(indexPath, [
    '{"id":"019db557-b60f-7273-82b0-512f66007da4","thread_name":"someone-else","updated_at":"2026-05-10T10:00:00Z"}',
  ]);

  const session: SessionRecord = {
    sessionId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    provider: 'codex', projectPath: '/p', displayTitle: 'not-in-index',
    updatedAt: '2026-05-10T10:00:00Z', jsonlPath,
  };
  const overview = await composePetOverview([session], new Date('2026-05-10T10:00:10Z'), { codexIndexPath: indexPath });

  assert.equal(overview.recent.length, 1);
  assert.equal(overview.recent[0].inActiveIndex, false);
  await rm(dir, { recursive: true, force: true });
});

test('composePetOverview leaves inActiveIndex undefined for non-codex sessions', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-overview-claude-'));
  const jsonlPath = path.join(dir, 'a.jsonl');
  await writeJsonl(jsonlPath, [
    '{"message":{"role":"user","content":"hi"},"timestamp":"2026-05-10T10:00:00Z"}',
  ]);

  const session: SessionRecord = {
    sessionId: 's-claude', provider: 'claude', projectPath: '/p', displayTitle: 'c',
    updatedAt: '2026-05-10T10:00:00Z', jsonlPath,
  };
  const overview = await composePetOverview([session], new Date('2026-05-10T10:00:10Z'));

  assert.equal(overview.recent.length, 1);
  assert.equal(overview.recent[0].inActiveIndex, undefined);
  await rm(dir, { recursive: true, force: true });
});
