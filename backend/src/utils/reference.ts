import { randomInt } from 'node:crypto';

// No 0/O/1/I so references are easy to read out at the front desk.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Human-friendly unique reference, e.g. HR-7KQ2M9XA. Uniqueness is enforced by a DB index. */
export function generateReference(length = 8): string {
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return `HR-${out}`;
}
