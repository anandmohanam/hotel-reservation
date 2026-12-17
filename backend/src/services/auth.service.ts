import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { isDuplicateKeyError } from '../db/transaction';
import { UserModel } from '../models/user.model';
import type { UserDto } from '../types/api';
import type { UserRole } from '../types/domain';
import { AppError, conflict, notFound } from '../utils/errors';
import type { LoginInput, RegisterInput } from '../validation/auth.schemas';
import { beginLoginAttempt, clearLoginAttempts, recordFailedLogin } from './loginThrottle.service';
import { toUserDto } from './mappers';

const BCRYPT_ROUNDS = env.NODE_ENV === 'test' ? 4 : 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/** Compared against when the email is unknown, so both paths take the same time (no user enumeration by timing). */
let dummyHash: string | null = null;
async function getDummyHash(): Promise<string> {
  dummyHash ??= await bcrypt.hash('not-a-real-password', BCRYPT_ROUNDS);
  return dummyHash;
}

/** Public registration always creates a guest; the role is never taken from the request. */
export async function register(input: RegisterInput): Promise<UserDto> {
  return createUser(input, 'guest');
}

export async function createUser(input: RegisterInput, role: UserRole): Promise<UserDto> {
  try {
    const user = await UserModel.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      role,
    });
    return toUserDto(user);
  } catch (err) {
    if (isDuplicateKeyError(err, 'email')) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
    throw err;
  }
}

/**
 * Verifies credentials with brute-force protection: after LOGIN_MAX_ATTEMPTS wrong passwords
 * the account is locked for LOGIN_LOCK_MINUTES (429 ACCOUNT_LOCKED), even if the right password
 * is then supplied. The lock check happens before bcrypt, so a locked account also costs the
 * server almost nothing to reject (important under a password-spraying DoS).
 */
export async function login(input: LoginInput): Promise<UserDto> {
  const attempt = await beginLoginAttempt(input.email);

  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? (await getDummyHash()));

  if (!user || !ok) {
    const { remaining, lock } = await recordFailedLogin(input.email, attempt);
    if (lock) throw lock;
    // Same message for unknown email and wrong password, so accounts can't be enumerated.
    throw new AppError(
      401,
      'INVALID_CREDENTIALS',
      `Invalid email or password. ${remaining} attempt${remaining === 1 ? '' : 's'} left before the account is locked for ${env.LOGIN_LOCK_MINUTES} minutes.`,
      { attemptsRemaining: remaining },
    );
  }

  await clearLoginAttempts(input.email);
  return toUserDto(user);
}

export async function getProfile(userId: string): Promise<UserDto> {
  const user = await UserModel.findById(userId);
  if (!user) throw notFound('User');
  return toUserDto(user);
}
