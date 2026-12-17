/**
 * Zero-install local development: starts a single-node MongoDB *replica set* (transactions need a
 * replica set) with data persisted under backend/, seeds it, then starts the API against it.
 * Connect MongoDB Compass to the URI printed on startup.
 *
 * Port: LOCAL_DB_PORT if set (strict). Otherwise 27017, or — if that is taken, e.g. by a MongoDB
 * installed as a Windows service — the next free port up to 27027.
 */
import 'dotenv/config';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const DEFAULT_PORT = 27017;
const FALLBACK_LIMIT = 10;

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer()
      .once('error', () => resolve(false))
      .once('listening', () => probe.close(() => resolve(true)))
      .listen(port, '127.0.0.1');
  });
}

async function choosePort(): Promise<number> {
  const configured = process.env.LOCAL_DB_PORT;
  if (configured) {
    const port = Number(configured);
    if (!(await isPortFree(port))) {
      throw new Error(
        `LOCAL_DB_PORT=${port} is already in use — another MongoDB (or a previous "npm run dev:local" that is ` +
          'still shutting down) is running. Wait a few seconds, stop it, or pick another LOCAL_DB_PORT in .env.',
      );
    }
    return port;
  }
  for (let port = DEFAULT_PORT; port <= DEFAULT_PORT + FALLBACK_LIMIT; port++) {
    if (await isPortFree(port)) {
      if (port !== DEFAULT_PORT) {
        console.log(`Port ${DEFAULT_PORT} is in use (probably an installed MongoDB service) — using port ${port} instead.`);
      }
      return port;
    }
  }
  throw new Error(`No free port between ${DEFAULT_PORT} and ${DEFAULT_PORT + FALLBACK_LIMIT}. Set LOCAL_DB_PORT in .env.`);
}

/**
 * A replica set stores its member address (host:port) in its own data files, so the same data
 * folder cannot be reopened on a different port. Each port therefore gets its own folder;
 * 27017 keeps the original `.mongo-data`.
 */
function dataDirFor(port: number): string {
  const name = port === DEFAULT_PORT ? '.mongo-data' : `.mongo-data-${port}`;
  return path.resolve(__dirname, '../..', name);
}

async function main() {
  const port = await choosePort();
  const dbPath = dataDirFor(port);
  mkdirSync(dbPath, { recursive: true });
  const replSet = await MongoMemoryReplSet.create({
    replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ port, dbPath, storageEngine: 'wiredTiger' }],
  });
  process.env.MONGODB_URI = `mongodb://127.0.0.1:${port}/hotel?replicaSet=rs0`;
  console.log(`\nLocal MongoDB replica set running on port ${port} (data in ${dbPath})`);
  console.log(`Compass connection string: mongodb://127.0.0.1:${port}/?replicaSet=rs0&directConnection=true\n`);

  // Import after MONGODB_URI is set, because config/env reads it at import time.
  const { startServer } = await import('../server.js');
  const { seedDatabase } = await import('./seedData.js');
  await startServer();
  await seedDatabase({
    email: process.env.SEED_ADMIN_EMAIL ?? 'admin@hotel.local',
    password: process.env.SEED_ADMIN_PASSWORD ?? 'admin12345',
  });
  console.log(`Staff login: ${process.env.SEED_ADMIN_EMAIL ?? 'admin@hotel.local'} (password from SEED_ADMIN_PASSWORD)`);
  console.log('Guest login: guest@hotel.local / guest12345');

  // Stop mongod cleanly (without deleting the data directory) on Ctrl+C.
  const stop = async () => {
    await replSet.stop({ doCleanup: false });
    process.exit(0);
  };
  process.once('SIGINT', () => void stop());
  process.once('SIGTERM', () => void stop());
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
