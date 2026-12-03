import { createHash, timingSafeEqual } from 'node:crypto';

// A separate read-only credential. Never accepts admin cookies or query tokens.
export function createMonitorAuth(getHash = () => process.env.MONITOR_TOKEN_SHA256) {
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const hash = getHash();
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) {
      return res.status(503).json({ status: 'fail', code: 'MONITOR_DISABLED' });
    }
    const match = /^Bearer ([a-f0-9]{64})$/i.exec(req.get('authorization') || '');
    if (!match || !timingSafeEqual(createHash('sha256').update(match[1]).digest(), Buffer.from(hash, 'hex'))) {
      return res.status(401).json({ status: 'fail', code: 'INVALID_MONITOR_TOKEN' });
    }
    next();
  };
}
