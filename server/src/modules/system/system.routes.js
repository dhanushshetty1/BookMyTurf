import express from 'express';
import prisma from '../../core/config/db.js';
import { getPlatformSetting, versionText } from '../../core/config/platform-settings.js';

const router = express.Router();

router.get('/time', (req, res) => {
  res.json({
    serverTime: new Date().toISOString(),
    timezone: 'UTC'
  });
});

/**
 * Whether TurfArena is up, for the apps' "back soon" screen: they ask this while the server is
 * unreachable and close the screen once it answers. Also tells apps the oldest version allowed.
 */
router.get('/status', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const minimum = getPlatformSetting('minAppVersion');
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.json({ ok: true, minAppVersion: minimum ? versionText(minimum) : null });
  } catch {
    return res.status(503).json({ ok: false });
  }
});

export default router;
