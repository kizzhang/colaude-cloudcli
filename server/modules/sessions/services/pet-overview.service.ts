import fsp from 'node:fs/promises';

import type { LLMProvider } from '@/shared/types.js';
import { tailJsonl } from '@/modules/sessions/services/jsonl-tail.js';

export type SessionRecord = {
  sessionId: string;
  provider: LLMProvider;
  projectPath: string | null;
  displayTitle: string;
  updatedAt: string;
  jsonlPath: string | null;
};

export type SessionOverviewDTO = SessionRecord & {
  unread: boolean;
  isRunning: boolean;
  lastSnippet: string;
  lastUserPromptTs: string | null;
  lastAgentActivityTs: string | null;
  inActiveIndex?: boolean;  // codex sessions only
};

export type ProviderCounts = { running: number; unread: number };

export type PetOverviewDTO = {
  providers: {
    claude: ProviderCounts;
    codex: ProviderCounts;
  };
  recent: SessionOverviewDTO[];
  stale: SessionOverviewDTO[];
};

const STALE_THRESHOLD_MS = 3 * 24 * 60 * 60 * 1000;
const RUNNING_THRESHOLD_MS = 60 * 1000;
const SNIPPET_LEN = 32;

async function mtimeMs(filePath: string | null): Promise<number | null> {
  if (!filePath) return null;
  try {
    const st = await fsp.stat(filePath);
    return st.mtimeMs;
  } catch {
    return null;
  }
}

async function loadCodexActiveIndex(indexPath: string | null): Promise<Set<string>> {
  if (!indexPath) return new Set();
  let raw: string;
  try {
    raw = await fsp.readFile(indexPath, 'utf-8');
  } catch {
    // File missing or unreadable — treat as empty index. The client-side
    // CodexIndexWatcher provides a second layer.
    return new Set();
  }
  const ids = new Set<string>();
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line) as { id?: string };
      if (obj.id) ids.add(obj.id);
    } catch {
      // tolerate malformed lines
    }
  }
  return ids;
}

async function enrich(session: SessionRecord, now: Date): Promise<SessionOverviewDTO> {
  const chunks = session.jsonlPath ? await tailJsonl(session.jsonlPath, 20) : [];
  let lastUserTs: string | null = null;
  let lastAgentTs: string | null = null;
  for (const c of chunks) {
    if (c.ts == null) continue;
    if (c.role === 'user' && (!lastUserTs || c.ts > lastUserTs)) lastUserTs = c.ts;
    if (c.role === 'assistant' && (!lastAgentTs || c.ts > lastAgentTs)) lastAgentTs = c.ts;
  }
  const unread = !!(lastAgentTs && (!lastUserTs || lastAgentTs > lastUserTs));

  const mtime = await mtimeMs(session.jsonlPath);
  const isRunning = mtime !== null && (now.getTime() - mtime) < RUNNING_THRESHOLD_MS;

  const lastChunk = chunks[chunks.length - 1];
  const lastSnippet = lastChunk ? lastChunk.content.slice(0, SNIPPET_LEN) : '';

  return {
    ...session,
    unread,
    isRunning,
    lastSnippet,
    lastUserPromptTs: lastUserTs,
    lastAgentActivityTs: lastAgentTs,
  };
}

const DEFAULT_CODEX_INDEX_PATH = `${process.env.HOME ?? ''}/.codex/session_index.jsonl`;

export async function composePetOverview(
  sessions: SessionRecord[],
  now: Date = new Date(),
  opts: { codexIndexPath?: string } = {},
): Promise<PetOverviewDTO> {
  const indexPath = opts.codexIndexPath ?? DEFAULT_CODEX_INDEX_PATH;
  const codexActiveIds = await loadCodexActiveIndex(indexPath);

  const enriched = await Promise.all(sessions.map((s) => enrich(s, now)));

  const providers = {
    claude: { running: 0, unread: 0 },
    codex:  { running: 0, unread: 0 },
  };

  const recent: SessionOverviewDTO[] = [];
  const stale: SessionOverviewDTO[]  = [];

  for (const s of enriched) {
    const age = now.getTime() - new Date(s.updatedAt).getTime();
    const isStale = age >= STALE_THRESHOLD_MS;

    if (s.provider === 'codex') {
      s.inActiveIndex = codexActiveIds.has(s.sessionId);
    }

    if (s.provider === 'claude' || s.provider === 'codex') {
      if (s.isRunning) providers[s.provider].running += 1;
      if (s.unread)    providers[s.provider].unread  += 1;
    }

    if (isStale) stale.push(s); else recent.push(s);
  }

  recent.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  stale.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));

  return { providers, recent: recent.slice(0, 50), stale };
}
