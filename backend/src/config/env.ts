import 'dotenv/config';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4100),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().positive().default(20),
  /** Absolute session lifetime: the user must sign in again after this, however active they are. */
  SESSION_TTL_HOURS: z.coerce.number().positive().default(8),
  /** Idle timeout: a session unused for this long is rejected (limits the value of a stolen cookie). */
  SESSION_IDLE_MINUTES: z.coerce.number().positive().default(30),
  /** Failed passwords allowed per account before it is temporarily locked. */
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(3),
  LOGIN_LOCK_MINUTES: z.coerce.number().positive().default(2),
  /** Shed load (503) when event-loop delay p99 exceeds this many ms. 0 disables. */
  MAX_EVENT_LOOP_LAG_MS: z.coerce.number().min(0).default(200),
  CORS_ORIGIN: z.string().default('http://localhost:5174'),
  HOTEL_TIMEZONE: z.string().default('UTC'),
  CURRENCY: z
    .string()
    .toUpperCase()
    .refine((c) => Intl.supportedValuesOf('currency').includes(c), { message: 'must be an ISO 4217 code such as USD, EUR or INR' })
    .default('USD'),
  AUTO_CONFIRM_RESERVATIONS: booleanString,
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const env: Env = loadEnv();

/** Business constants. Kept in one place so tests and README stay in sync. */
export const bookingRules = {
  /** Latest check-out date a guest may book, counted in days from today. */
  bookingHorizonDays: 365,
  maxNightsPerStay: 30,
  maxRoomsPerReservation: 5,
} as const;
