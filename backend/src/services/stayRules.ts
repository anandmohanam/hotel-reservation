import { bookingRules } from '../config/env';
import { addDays, nightsBetween } from '../utils/dates';
import { badRequest } from '../utils/errors';

/**
 * Date rules shared by availability search, quotes and booking. Pure so they can be unit tested
 * with an injected "today".
 */
export function assertValidStay(checkIn: Date, checkOut: Date, today: Date): void {
  if (checkIn < today) {
    throw badRequest('VALIDATION_ERROR', 'Check-in date cannot be in the past');
  }
  if (checkOut <= checkIn) {
    throw badRequest('VALIDATION_ERROR', 'Check-out must be after check-in');
  }
  if (nightsBetween(checkIn, checkOut) > bookingRules.maxNightsPerStay) {
    throw badRequest('VALIDATION_ERROR', `A stay cannot exceed ${bookingRules.maxNightsPerStay} nights`);
  }
  if (checkOut > addDays(today, bookingRules.bookingHorizonDays)) {
    throw badRequest(
      'VALIDATION_ERROR',
      `Bookings can be made up to ${bookingRules.bookingHorizonDays} days in advance`,
    );
  }
}

/** Capacity is per room; a multi-room reservation can hold capacity x rooms guests. */
export function fitsCapacity(capacity: number, guestCount: number, roomCount: number): boolean {
  return guestCount <= capacity * roomCount;
}
