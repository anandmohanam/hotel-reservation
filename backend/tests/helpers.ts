import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/db/connection';
import { RoomTypeModel, type RoomType } from '../src/models/roomType.model';
import { createUser } from '../src/services/auth.service';
import { createSession } from '../src/services/session.service';
import type { UserRole } from '../src/types/domain';
import { addDays, formatDateOnly, hotelToday } from '../src/utils/dates';

export const app = createApp();
export const api = () => request(app);

/** Connects once per file and wipes data (but keeps indexes) before every test. */
export function useTestDatabase(): void {
  beforeAll(async () => {
    await connectDatabase(process.env.MONGODB_URI);
  });
  beforeEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });
  afterAll(async () => {
    await disconnectDatabase();
  });
}

export const TEST_UA = 'vitest-agent';

/** What a browser would send: the session cookie, the CSRF header and its User-Agent. */
export function authHeaders(token: string, csrfToken: string): Record<string, string> {
  return {
    Cookie: `gih_session=${token}; gih_csrf=${csrfToken}`,
    'X-CSRF-Token': csrfToken,
    'User-Agent': TEST_UA,
  };
}

let userSeq = 0;
export async function createTestUser(role: UserRole = 'guest') {
  userSeq += 1;
  const user = await createUser(
    { name: `${role} ${userSeq}`, email: `${role}${userSeq}@test.local`, password: 'password123' },
    role,
  );
  const session = await createSession(user, { userAgent: TEST_UA, ip: '127.0.0.1' });
  return { user, session, auth: authHeaders(session.token, session.csrfToken) };
}

export async function createTestRoomType(overrides: Partial<Omit<RoomType, '_id'>> = {}) {
  const doc = await RoomTypeModel.create({
    name: `Room ${Math.random().toString(36).slice(2, 8)}`,
    description: 'A comfortable test room with everything you need.',
    capacity: 2,
    facilities: ['Wi-Fi'],
    pricePerNightCents: 10000,
    totalInventory: 1,
    isActive: true,
    ...overrides,
  });
  return doc;
}

/** YYYY-MM-DD for today + n days (hotel timezone). */
export function day(n: number): string {
  return formatDateOnly(addDays(hotelToday(), n));
}
