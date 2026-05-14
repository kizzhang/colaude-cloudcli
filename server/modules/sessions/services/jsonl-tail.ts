import fsp from 'node:fs/promises';

export type JsonlChunk = {
  role: 'user' | 'assistant' | 'tool' | 'system' | 'other';
  content: string;
  ts: string | null;
};

const ROLE_KEYS = new Set(['user', 'assistant', 'tool', 'system']);

function normalizeRole(value: unknown): JsonlChunk['role'] {
  if (typeof value !== 'string') return 'other';
  return ROLE_KEYS.has(value) ? (value as JsonlChunk['role']) : 'other';
}

function coerceContent(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((block) => {
        if (block && typeof block === 'object' && 'text' in block && typeof (block as Record<string, unknown>).text === 'string') {
          return (block as { text: string }).text;
        }
        return '';
      })
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

function parseLine(line: string): JsonlChunk | null {
  if (!line.trim()) return null;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }

  if (obj.message && typeof obj.message === 'object') {
    const msg = obj.message as Record<string, unknown>;
    return {
      role: normalizeRole(msg.role),
      content: coerceContent(msg.content),
      ts: (typeof obj.timestamp === 'string' ? obj.timestamp : null),
    };
  }

  if (typeof obj.role === 'string') {
    return {
      role: normalizeRole(obj.role),
      content: coerceContent(obj.content),
      ts: typeof obj.timestamp === 'string' ? obj.timestamp : null,
    };
  }

  return null;
}

export async function tailJsonl(filePath: string, n: number): Promise<JsonlChunk[]> {
  let raw: string;
  try {
    raw = await fsp.readFile(filePath, 'utf-8');
  } catch (err) {
    // ENOENT means session file doesn't exist yet (brand-new session); return empty.
    // Other errors (EACCES, EISDIR, etc.) should be surfaced so callers can handle ops issues.
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
  const lines = raw.split('\n');
  const out: JsonlChunk[] = [];
  for (let i = lines.length - 1; i >= 0 && out.length < n; i--) {
    const chunk = parseLine(lines[i]);
    if (chunk) out.unshift(chunk);
  }
  return out;
}
