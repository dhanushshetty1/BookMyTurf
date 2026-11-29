import app from './app.js';
import prisma from './core/config/db.js';
import { startBookingWorkers, stopBookingWorkers } from './core/workers/booking-workers.js';
import { validateProductionConfig } from './core/config/production-config.js';
import { startPlatformSettingsRefresh, stopPlatformSettingsRefresh } from './core/config/platform-settings.js';

const PORT = process.env.PORT || 5000;
/** How long in-flight requests and the current worker pass get to finish on shutdown. */
const SHUTDOWN_GRACE_MS = 15_000;

async function start() {
  try {
    validateProductionConfig();
    await prisma.$connect();
    console.log('Database connected successfully.');
  } catch (error) {
    console.error('Startup failed:', error);
    process.exit(1);
  }

  await startPlatformSettingsRefresh();
  startBookingWorkers();
  const server = app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });

  // Deploys and scaling send SIGTERM: stop taking requests, let in-flight work finish, then exit.
  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} received, shutting down...`);
    const force = setTimeout(() => {
      console.error('Shutdown took too long, exiting.');
      process.exit(1);
    }, SHUTDOWN_GRACE_MS);
    force.unref();
    try {
      await new Promise((resolve) => server.close(resolve));
      stopPlatformSettingsRefresh();
      await stopBookingWorkers();
      await prisma.$disconnect();
      process.exit(0);
    } catch (error) {
      console.error('Shutdown failed:', error);
      process.exit(1);
    }
  };
  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
  process.on('SIGINT', () => { void shutdown('SIGINT'); });
}

void start();
