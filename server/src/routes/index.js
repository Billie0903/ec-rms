import { Router } from 'express';
import authRoutes from './auth.routes.js';
import { residentSummaryRoutes, summaryRoutes } from './summary.routes.js';

const router = Router();

router.get('/health', (req, res) => res.json({ success: true, data: { status: 'ok' } }));
router.use('/auth', authRoutes);
router.use('/residents', residentSummaryRoutes);
router.use('/summaries', summaryRoutes);

export default router;
