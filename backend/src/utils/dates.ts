import { env } from '../config/env';

/**
 * Stays are modelled as calendar dates (no time component). Every date-only value is stored as
 * a UTC-midnight `Date`, so "2026-12-01" is always 2026-12-01T00:00:00.000Z regardless of server TZ.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseDateOnly(value: string): Date | null {
  if (!ISO_DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Reject rollovers such as 2026-02-31 -> 2026-03-03.
  return formatDateOnly(date) === value ? date : null;
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Number of nights between two date-only values (check-out minus check-in). */
export function nightsBetween(checkIn: Date, checkOut: Date): number {
  return Math.round((checkOut.getTime() - checkIn.getTime()) / DAY_MS);
}

/** Every night of the stay: [checkIn, checkOut). */
export function eachNight(checkIn: Date, checkOut: Date): Date[] {
  const nights: Date[] = [];
  for (let d = checkIn; d < checkOut; d = addDays(d, 1)) nights.push(d);
  return nights;
}

/** Today's calendar date in the hotel's timezone, as UTC midnight. `now` is injectable for tests. */
export function hotelToday(now: Date = new Date(), timeZone: string = env.HOTEL_TIMEZONE): Date {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return new Date(`${formatted}T00:00:00.000Z`);
}
