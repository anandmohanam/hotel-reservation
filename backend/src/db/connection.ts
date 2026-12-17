import mongoose from 'mongoose';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { explainConnectionFailure } from './diagnose';
import { ReservationModel } from '../models/reservation.model';
import { RoomNightModel } from '../models/roomNight.model';
import { RoomTypeModel } from '../models/roomType.model';
import { LoginAttemptModel } from '../models/loginAttempt.model';
import { SessionModel } from '../models/session.model';
import { UserModel } from '../models/user.model';

mongoose.set('strictQuery', true);

export async function connectDatabase(uri: string = env.MONGODB_URI): Promise<typeof mongoose> {
  let conn: typeof mongoose;
  try {
    conn = await mongoose.connect(uri, {
      maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
      // Fail fast instead of hanging requests when the DB is unreachable.
      serverSelectionTimeoutMS: 5_000,
      socketTimeoutMS: 30_000,
      retryWrites: true,
    });
  } catch (err) {
    await mongoose.disconnect().catch(() => undefined);
    // Replace the driver's topology dump with something a person can act on.
    throw await explainConnectionFailure(uri, err);
  }
  await ensureIndexes();
  logger.info({ db: conn.connection.name }, 'MongoDB connected');
  return conn;
}

/**
 * Indexes are part of correctness here (the unique (roomType, date) key backs the inventory
 * ledger, the idempotency index backs duplicate-submit protection), so they are created
 * explicitly at startup rather than relying on background autoIndex timing. This also creates
 * the collections up-front so the first booking transaction doesn't have to.
 */
export async function ensureIndexes(): Promise<void> {
  await Promise.all([
    UserModel.createIndexes(),
    RoomTypeModel.createIndexes(),
    RoomNightModel.createIndexes(),
    ReservationModel.createIndexes(),
    SessionModel.createIndexes(),
    LoginAttemptModel.createIndexes(),
  ]);
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
