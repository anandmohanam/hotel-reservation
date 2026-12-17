import { Schema, model, type Types } from 'mongoose';
import { USER_ROLES, type UserRole } from '../types/domain';

/**
 * Server-side session. The browser only holds a random 256-bit token in an httpOnly cookie;
 * the database stores its SHA-256 hash as `_id`, so a leaked database dump cannot be replayed
 * as cookies. Storing sessions in MongoDB keeps API instances stateless (any instance can
 * resolve any session) while still allowing real logout / revocation.
 */
export interface Session {
  /** sha256(token), hex. */
  _id: string;
  user: Types.ObjectId;
  role: UserRole;
  email: string;
  name: string;
  /** sha256(csrfToken): state-changing requests must echo the token in X-CSRF-Token. */
  csrfHash: string;
  /** sha256(User-Agent) at login; a mismatch indicates the cookie was replayed elsewhere. */
  userAgentHash: string;
  ip: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  /** Absolute expiry; MongoDB's TTL monitor deletes the document after this. */
  expiresAt: Date;
  revokedAt: Date | null;
}

const sessionSchema = new Schema<Session>(
  {
    _id: { type: String, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: USER_ROLES, required: true },
    email: { type: String, required: true },
    name: { type: String, required: true },
    csrfHash: { type: String, required: true },
    userAgentHash: { type: String, required: true },
    ip: { type: String, default: null },
    createdAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
  },
  { versionKey: false },
);

// Expired sessions are removed automatically.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// "Sign out everywhere" and admin revocation.
sessionSchema.index({ user: 1 });

export const SessionModel = model<Session>('Session', sessionSchema);
