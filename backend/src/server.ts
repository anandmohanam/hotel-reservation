import { createApp } from './app';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase } from './db/connection';
import { startLoadMonitor } from './middleware/security';
import { logger } from './utils/logger';

export async function startServer(): Promise<void> {
  await connectDatabase();
  const app = createApp();
  const server = app.listen(env.PORT, () => logger.info(`API listening on http://localhost:${env.PORT}`));
  server.on('error', (err: NodeJS.ErrnoException) => {
    logger.fatal({ err }, err.code === 'EADDRINUSE' ? `Port ${env.PORT} is already in use (set PORT in .env)` : 'server error');
    process.exit(1);
  });

  // Slow-client (Slowloris-style) DoS protection: a client must send its headers within 10s and
  // the whole request within 20s, or the socket is closed.
  server.headersTimeout = 10_000;
  server.requestTimeout = 20_000;
  server.keepAliveTimeout = 61_000; // > typical LB idle timeout (60s) to avoid 502s
  server.maxHeadersCount = 100;
  server.maxRequestsPerSocket = 1_000;
  const stopLoadMonitor = startLoadMonitor();

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down: draining connections');
    stopLoadMonitor();
    // Stop accepting new connections, let in-flight requests (and their transactions) finish.
    server.close(async () => {
      await disconnectDatabase().catch(() => undefined);
      logger.info('shutdown complete');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 15_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  startServer().catch((err) => {
    // Print the message plainly: startup errors (e.g. database setup) are meant to be read by a person.
    logger.fatal(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
