import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createMonitorAuth } from '../middlewares/monitorAuth.js';

export function createMonitorRouter(controller, { getHash, limit = 120 } = {}) {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use(rateLimit({
    windowMs: 60_000, limit, standardHeaders: true, legacyHeaders: false,
    message: { status: 'fail', code: 'MONITOR_RATE_LIMITED' },
  }));
  router.use(createMonitorAuth(getHash));
  router.get('/catalogo', controller.catalog);
  router.get('/logins', controller.logins);
  router.use((_req, res) => res.status(404).json({ status: 'fail', code: 'MONITOR_NOT_FOUND' }));
  return router;
}
