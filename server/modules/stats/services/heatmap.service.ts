import { projectsDb, sessionsDb } from '@/modules/database/index.js';
import { AppError } from '@/shared/utils.js';

export type HeatmapBucket = {
  date: string;
  provider: string;
  count: number;
};

export type ProjectHeatmapResponse = {
  projectId: string;
  projectPath: string;
  fromDate: string;
  toDate: string;
  days: number;
  buckets: HeatmapBucket[];
};

const MIN_DAYS = 7;
const MAX_DAYS = 365;
const DEFAULT_DAYS = 180;

function clampDays(rawDays: unknown): number {
  const n = Number(rawDays);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_DAYS;
  return Math.min(Math.max(Math.floor(n), MIN_DAYS), MAX_DAYS);
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Aggregate per-provider session activity for a project across the trailing
 * `days` window. Returns one bucket per (date, provider) that has any
 * activity — caller fills in zero-cells for days that are missing.
 */
export function getProjectHeatmap(projectId: string, rawDays: unknown): ProjectHeatmapResponse {
  const project = projectsDb.getProjectById(projectId);
  if (!project) {
    throw new AppError(`Project "${projectId}" was not found.`, {
      code: 'PROJECT_NOT_FOUND',
      statusCode: 404,
    });
  }

  const days = clampDays(rawDays);
  const today = new Date();
  const fromDateObj = new Date(today);
  fromDateObj.setUTCDate(fromDateObj.getUTCDate() - (days - 1));
  const fromDate = toIsoDate(fromDateObj);
  const toDate = toIsoDate(today);

  const buckets = sessionsDb.getProjectSessionDailyCounts(project.project_path, fromDate);

  return {
    projectId: project.project_id,
    projectPath: project.project_path,
    fromDate,
    toDate,
    days,
    buckets,
  };
}
