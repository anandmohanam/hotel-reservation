import { Types } from 'mongoose';
import { z } from 'zod';
import { parseDateOnly } from '../utils/dates';

export const objectId = z.string().refine((v) => Types.ObjectId.isValid(v) && /^[a-f\d]{24}$/i.test(v), {
  message: 'Invalid id',
});

export const idParams = z.object({ id: objectId });

/** "YYYY-MM-DD" -> UTC-midnight Date. */
export const dateOnly = z.string().transform((value, ctx) => {
  const date = parseDateOnly(value);
  if (!date) {
    ctx.addIssue({ code: 'custom', message: `Invalid date "${value}", expected YYYY-MM-DD` });
    return z.NEVER;
  }
  return date;
});

export const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
};

/** Query string booleans: only the literal strings "true" / "false" are accepted. */
export const queryBoolean = z.enum(['true', 'false']).transform((v) => v === 'true');
