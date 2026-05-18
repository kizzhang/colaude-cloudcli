import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import { authenticatedFetch } from '../utils/api';
import type { LLMProvider, Project, ProjectSession } from '../types/app';
import ProviderChip from '../components/llm-logo-provider/ProviderChip';
import { PROVIDER_ORDER, resolveProviderToken } from '../components/llm-logo-provider/providerTokens';
import ActivityHeatmap, { type HeatmapBucket } from '../components/stats/ActivityHeatmap';

type ProjectSessionsResponse = {
  projectId: string;
  sessions: ProjectSession[];
  cursorSessions: ProjectSession[];
  codexSessions: ProjectSession[];
  geminiSessions: ProjectSession[];
  sessionMeta?: { hasMore?: boolean; total?: number };
};

type HeatmapResponse = {
  projectId: string;
  projectPath: string;
  fromDate: string;
  toDate: string;
  days: number;
  buckets: HeatmapBucket[];
};

const PROVIDER_KEY: Record<LLMProvider, keyof Pick<ProjectSessionsResponse, 'sessions' | 'cursorSessions' | 'codexSessions' | 'geminiSessions'>> = {
  claude: 'sessions',
  cursor: 'cursorSessions',
  codex: 'codexSessions',
  gemini: 'geminiSessions',
};

function isProvider(value: string | null): value is LLMProvider {
  return value !== null && PROVIDER_ORDER.includes(value as LLMProvider);
}

function getSessionsForProvider(payload: ProjectSessionsResponse | null, provider: LLMProvider): ProjectSession[] {
  if (!payload) return [];
  const list = payload[PROVIDER_KEY[provider]];
  return Array.isArray(list) ? list : [];
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString();
}

function sessionDateKey(session: ProjectSession): string {
  const stamp = (session.lastActivity as string | undefined) ?? (session.updated_at as string | undefined) ?? (session.created_at as string | undefined);
  if (!stamp) return '';
  const d = new Date(stamp);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function sortSessionsDesc(a: ProjectSession, b: ProjectSession): number {
  const aStamp = (a.lastActivity as string | undefined) ?? (a.updated_at as string | undefined) ?? '';
  const bStamp = (b.lastActivity as string | undefined) ?? (b.updated_at as string | undefined) ?? '';
  return bStamp.localeCompare(aStamp);
}

function ProviderColumnHeader({ provider, count, projectId }: { provider: LLMProvider; count: number; projectId: string }) {
  const token = resolveProviderToken(provider);
  return (
    <div className="editorial-rule-bottom mb-4 flex items-baseline justify-between pb-3" data-provider={provider}>
      <div>
        <div className="editorial-kicker editorial-provider-underline pb-1" style={{ color: token.cssVar }}>
          {token.label}
        </div>
        <div className="editorial-display mt-1 text-2xl" style={{ color: token.cssVar }}>
          {count}
          <span className="editorial-body ml-2 text-xs opacity-60">sessions</span>
        </div>
      </div>
      <Link
        to={`/?projectId=${projectId}&provider=${provider}`}
        className="editorial-kicker hover:underline"
      >
        Open →
      </Link>
    </div>
  );
}

function SessionCard({ session, provider }: { session: ProjectSession; provider: LLMProvider }) {
  const summary = (session.summary as string | undefined) || (session.title as string | undefined) || (session.name as string | undefined) || (session.id as string);
  const stamp = formatTimestamp((session.lastActivity as string | undefined) ?? (session.updated_at as string | undefined));
  const trimmed = summary.length > 80 ? `${summary.slice(0, 77)}...` : summary;
  return (
    <div className="editorial-rule-bottom py-3" data-provider={provider}>
      <div className="editorial-display text-base leading-snug">{trimmed}</div>
      <div className="editorial-body mt-1 flex items-center gap-3 text-xs opacity-70">
        {typeof session.messageCount === 'number' && (
          <span className="tabular-nums">{session.messageCount} msg</span>
        )}
        {stamp && <span>{stamp}</span>}
        <span className="truncate font-mono opacity-60">{(session.id as string).slice(0, 8)}</span>
      </div>
    </div>
  );
}

function DateBand({
  date,
  leftSessions,
  rightSessions,
  leftProvider,
  rightProvider,
}: {
  date: string;
  leftSessions: ProjectSession[];
  rightSessions: ProjectSession[];
  leftProvider: LLMProvider;
  rightProvider: LLMProvider;
}) {
  const both = leftSessions.length > 0 && rightSessions.length > 0;
  return (
    <div className="relative grid grid-cols-2 gap-0" data-both={both ? 'true' : 'false'}>
      <div className="col-span-2 mb-2 mt-4 flex items-center gap-3">
        <span className="editorial-section-number text-xs">{date}</span>
        <div className="editorial-rule-top flex-1" />
        {both && <span className="editorial-kicker text-[9px]">both</span>}
      </div>
      <div className="pr-6">
        {leftSessions.map((s) => (
          <SessionCard key={`l-${s.id}`} session={s} provider={leftProvider} />
        ))}
      </div>
      <div className="editorial-column-rule pl-6">
        {rightSessions.map((s) => (
          <SessionCard key={`r-${s.id}`} session={s} provider={rightProvider} />
        ))}
      </div>
    </div>
  );
}

export default function ProjectCompare() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const leftRaw = searchParams.get('left');
  const rightRaw = searchParams.get('right');
  const left: LLMProvider = isProvider(leftRaw) ? leftRaw : 'claude';
  const right: LLMProvider = isProvider(rightRaw) ? rightRaw : 'codex';

  const [project, setProject] = useState<Project | null>(null);
  const [sessions, setSessions] = useState<ProjectSessionsResponse | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const [projectsRes, sessionsRes, heatmapRes] = await Promise.all([
          authenticatedFetch('/api/projects'),
          authenticatedFetch(`/api/projects/${encodeURIComponent(projectId)}/sessions?limit=200`),
          authenticatedFetch(`/api/stats/projects/${encodeURIComponent(projectId)}/heatmap?days=180`),
        ]);

        if (!projectsRes.ok) throw new Error(`projects ${projectsRes.status}`);
        if (!sessionsRes.ok) throw new Error(`sessions ${sessionsRes.status}`);
        if (!heatmapRes.ok) throw new Error(`heatmap ${heatmapRes.status}`);

        const projectsList = (await projectsRes.json()) as Project[];
        const sessionsPayload = (await sessionsRes.json()) as ProjectSessionsResponse;
        const heatmapPayload = (await heatmapRes.json()) as HeatmapResponse;

        if (cancelled) return;

        setProject(projectsList.find((p) => p.projectId === projectId) ?? null);
        setSessions(sessionsPayload);
        setHeatmap(heatmapPayload);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load compare data');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const leftSessions = useMemo(() => getSessionsForProvider(sessions, left).slice().sort(sortSessionsDesc), [sessions, left]);
  const rightSessions = useMemo(() => getSessionsForProvider(sessions, right).slice().sort(sortSessionsDesc), [sessions, right]);

  const dateGroups = useMemo(() => {
    const dates = new Set<string>();
    [...leftSessions, ...rightSessions].forEach((s) => {
      const d = sessionDateKey(s);
      if (d) dates.add(d);
    });
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [leftSessions, rightSessions]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, { left: ProjectSession[]; right: ProjectSession[] }>();
    for (const s of leftSessions) {
      const d = sessionDateKey(s);
      if (!d) continue;
      if (!map.has(d)) map.set(d, { left: [], right: [] });
      map.get(d)!.left.push(s);
    }
    for (const s of rightSessions) {
      const d = sessionDateKey(s);
      if (!d) continue;
      if (!map.has(d)) map.set(d, { left: [], right: [] });
      map.get(d)!.right.push(s);
    }
    return map;
  }, [leftSessions, rightSessions]);

  const updateProvider = (side: 'left' | 'right', value: LLMProvider) => {
    const next = new URLSearchParams(searchParams);
    next.set(side, value);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-8 py-10">
        <header className="mb-10">
          <Link to="/" className="editorial-kicker hover:underline">← Back</Link>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="editorial-section-number text-base">§ compare</span>
            {project?.emoji && <span className="text-2xl">{project.emoji}</span>}
            <h1 className="editorial-display text-4xl">{project?.displayName ?? projectId}</h1>
          </div>
          {project?.fullPath && (
            <div className="editorial-body mt-1 font-mono text-sm opacity-60">{project.fullPath}</div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <span className="editorial-kicker">left</span>
            <select
              value={left}
              onChange={(e) => updateProvider('left', e.target.value as LLMProvider)}
              className="editorial-body border-b border-border bg-transparent pb-0.5 text-sm focus:outline-none"
            >
              {PROVIDER_ORDER.map((p) => (
                <option key={p} value={p}>{resolveProviderToken(p).label}</option>
              ))}
            </select>
            <span className="editorial-kicker opacity-50">vs</span>
            <span className="editorial-kicker">right</span>
            <select
              value={right}
              onChange={(e) => updateProvider('right', e.target.value as LLMProvider)}
              className="editorial-body border-b border-border bg-transparent pb-0.5 text-sm focus:outline-none"
            >
              {PROVIDER_ORDER.map((p) => (
                <option key={p} value={p}>{resolveProviderToken(p).label}</option>
              ))}
            </select>
            <div className="ml-auto flex items-center gap-2">
              {PROVIDER_ORDER.map((p) => (
                <ProviderChip
                  key={p}
                  provider={p}
                  count={getSessionsForProvider(sessions, p).length}
                  variant="pill"
                />
              ))}
            </div>
          </div>
        </header>

        {loading && <div className="editorial-body text-sm opacity-60">Loading…</div>}
        {error && <div className="editorial-body text-sm text-red-600">{error}</div>}

        {!loading && !error && heatmap && (
          <section className="mb-12">
            <div className="editorial-kicker mb-3">Activity · last {heatmap.days} days</div>
            <ActivityHeatmap
              buckets={heatmap.buckets}
              fromDate={heatmap.fromDate}
              toDate={heatmap.toDate}
              providers={[left, right]}
            />
          </section>
        )}

        {!loading && !error && (
          <section>
            <div className="mb-2 grid grid-cols-2 gap-0">
              <ProviderColumnHeader provider={left} count={leftSessions.length} projectId={projectId} />
              <div className="editorial-column-rule pl-6">
                <ProviderColumnHeader provider={right} count={rightSessions.length} projectId={projectId} />
              </div>
            </div>

            {dateGroups.length === 0 && (
              <div className="editorial-body py-6 text-sm opacity-60">
                No sessions yet for this project on either provider.
              </div>
            )}

            {dateGroups.map((date) => {
              const day = sessionsByDate.get(date) ?? { left: [], right: [] };
              return (
                <DateBand
                  key={date}
                  date={date}
                  leftSessions={day.left}
                  rightSessions={day.right}
                  leftProvider={left}
                  rightProvider={right}
                />
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}
