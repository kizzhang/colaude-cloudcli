import { useMemo } from 'react';

import type { LLMProvider } from '../../types/app';
import { resolveProviderToken } from '../llm-logo-provider/providerTokens';

export type HeatmapBucket = {
  date: string;
  provider: string;
  count: number;
};

type ActivityHeatmapProps = {
  buckets: HeatmapBucket[];
  fromDate: string;
  toDate: string;
  providers: LLMProvider[];
  className?: string;
};

const CELL_SIZE = 10;
const CELL_GAP = 2;
const ROW_GAP = 4;

function enumerateDates(fromDate: string, toDate: string): string[] {
  const out: string[] = [];
  const start = new Date(`${fromDate}T00:00:00Z`);
  const end = new Date(`${toDate}T00:00:00Z`);
  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime()) {
    out.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

function buildLookup(buckets: HeatmapBucket[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const bucket of buckets) {
    map.set(`${bucket.provider}:${bucket.date}`, bucket.count);
  }
  return map;
}

function intensityFromCount(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(1, 0.18 + (count / max) * 0.82);
}

/**
 * Magazine-style two-row activity strip. Each row is a provider; each column
 * a date in the trailing window. Cell opacity scales with daily session count.
 */
export default function ActivityHeatmap({ buckets, fromDate, toDate, providers, className = '' }: ActivityHeatmapProps) {
  const dates = useMemo(() => enumerateDates(fromDate, toDate), [fromDate, toDate]);
  const lookup = useMemo(() => buildLookup(buckets), [buckets]);
  const max = useMemo(() => buckets.reduce((m, b) => Math.max(m, b.count), 0), [buckets]);

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {providers.map((provider) => {
        const token = resolveProviderToken(provider);
        return (
          <div key={provider} className="flex items-center gap-3">
            <span
              data-provider={provider}
              className="editorial-kicker w-16 flex-shrink-0"
              style={{ color: token.cssVar }}
            >
              {token.label}
            </span>
            <div
              className="flex"
              style={{ gap: `${CELL_GAP}px` }}
            >
              {dates.map((date) => {
                const count = lookup.get(`${provider}:${date}`) ?? 0;
                const intensity = intensityFromCount(count, max);
                const title = `${date} · ${token.label} · ${count} session${count === 1 ? '' : 's'}`;
                return (
                  <div
                    key={date}
                    title={title}
                    style={{
                      width: CELL_SIZE,
                      height: CELL_SIZE,
                      backgroundColor: count > 0 ? token.cssVar : 'transparent',
                      opacity: count > 0 ? intensity : 1,
                      border: count > 0 ? 'none' : '1px solid var(--editorial-rule)',
                    }}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
      <div
        className="editorial-kicker mt-1 flex justify-between text-[9px]"
        style={{ marginLeft: 64 + 12, marginRight: 0 }}
      >
        <span>{fromDate}</span>
        <span style={{ marginLeft: ROW_GAP }}>{toDate}</span>
      </div>
    </div>
  );
}
