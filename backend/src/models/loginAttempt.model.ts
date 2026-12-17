import { Schema, model } from 'mongoose';

/**
 * Failed-login counter per email (tracked for unknown emails too, so a lockout never reveals
 * whether an account exists). Lives in MongoDB rather than process memory so the limit holds
 * across restarts and across every API instance behind the load balancer.
 */
export interface LoginAttempt {
  /** Lower-cased email. */
  _id: string;
  count: number;
  windowStart: Date;
  lockUntil: Date | null;
  /** TTL: the document disappears once neither the window nor the lock matter any more. */
  expiresAt: Date;
}

const loginAttemptSchema = new Schema<LoginAttempt>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    windowStart: { type: Date, required: true },
    lockUntil: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const LoginAttemptModel = model<LoginAttempt>('LoginAttempt', loginAttemptSchema);
