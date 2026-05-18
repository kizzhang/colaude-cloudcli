import express from 'express';

import { getProjectHeatmap } from '@/modules/stats/services/heatmap.service.js';
import { asyncHandler } from '@/shared/utils.js';

const router = express.Router();

router.get(
  '/projects/:projectId/heatmap',
  asyncHandler(async (req, res) => {
    const projectId = typeof req.params.projectId === 'string' ? req.params.projectId : '';
    const heatmap = getProjectHeatmap(projectId, req.query.days);
    res.json(heatmap);
  }),
);

export default router;
