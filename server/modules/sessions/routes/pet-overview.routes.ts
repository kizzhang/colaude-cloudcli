import express, { type Router } from 'express';

import { sessionsDb } from '@/modules/database/index.js';
import { composePetOverview, type SessionRecord } from '@/modules/sessions/services/pet-overview.service.js';

const router: Router = express.Router();

router.get('/overview', async (_req, res) => {
  try {
    const rows = sessionsDb.getAllSessions();
    const records: SessionRecord[] = rows.map((row) => ({
      sessionId: row.session_id,
      provider: row.provider as SessionRecord['provider'],
      projectPath: row.project_path,
      displayTitle: row.custom_name || row.session_id,
      updatedAt: row.updated_at,
      jsonlPath: row.jsonl_path,
    }));
    const overview = await composePetOverview(records, new Date());
    res.json(overview);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[pet-overview] failed', { error: message });
    res.status(500).json({ error: 'Failed to load pet overview' });
  }
});

export default router;
