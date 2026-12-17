import { nightsBetween } from './dates';

export interface PriceQuote {
  nights: number;
  roomCount: number;
  pricePerNightCents: number;
  totalAmountCents: number;
}

/**
 * Money is kept in integer minor units (cents) end-to-end to avoid floating point rounding.
 * This is the only place a reservation total is calculated; the client never supplies it.
 */
export function calculateQuote(
  pricePerNightCents: number,
  checkIn: Date,
  checkOut: Date,
  roomCount: number,
): PriceQuote {
  if (!Number.isInteger(pricePerNightCents) || pricePerNightCents < 0) {
    throw new Error('pricePerNightCents must be a non-negative integer');
  }
  if (!Number.isInteger(roomCount) || roomCount < 1) {
    throw new Error('roomCount must be a positive integer');
  }
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) throw new Error('A stay must be at least one night');
  return {
    nights,
    roomCount,
    pricePerNightCents,
    totalAmountCents: pricePerNightCents * nights * roomCount,
  };
}
