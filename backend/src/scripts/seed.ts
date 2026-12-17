import 'dotenv/config';
import { connectDatabase, disconnectDatabase } from '../db/connection';
import { logger } from '../utils/logger';
import { seedDatabase } from './seedData';

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (min 8 chars) in .env');
  }
  await connectDatabase();
  await seedDatabase({ email, password });
  await disconnectDatabase();
}

main().catch((err: unknown) => {
  // Plain message: the connection diagnosis is written for a person to read.
  logger.error(`seed failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
