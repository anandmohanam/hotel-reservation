import { describe, expect, it } from 'vitest';
import { canCheckIn, canGuestCancel, canTransition } from '../../src/services/reservationLifecycle';
import { assertValidStay, fitsCapacity } from '../../src/services/stayRules';
import { eachNight, hotelToday, nightsBetween, parseDateOnly } from '../../src/utils/dates';
import { calculateQuote } from '../../src/utils/pricing';

const d = (s: string) => parseDateOnly(s)!;

describe('price calculation', () => {
  it('multiplies the stored nightly price by nights and rooms, in integer cents', () => {
    expect(calculateQuote(12_345, d('2027-01-10'), d('2027-01-13'), 2)).toEqual({
      nights: 3,
      roomCount: 2,
      pricePerNightCents: 12_345,
      totalAmountCents: 74_070,
    });
  });

  it('counts nights across month and DST boundaries correctly', () => {
    expect(nightsBetween(d('2027-03-27'), d('2027-04-02'))).toBe(6);
    expect(eachNight(d('2027-02-27'), d('2027-03-02')).length).toBe(3);
  });

  it('rejects zero-night stays and invalid prices', () => {
    expect(() => calculateQuote(1000, d('2027-01-10'), d('2027-01-10'), 1)).toThrow();
    expect(() => calculateQuote(99.5, d('2027-01-10'), d('2027-01-11'), 1)).toThrow();
  });
});

describe('date parsing', () => {
  it('rejects impossible calendar dates', () => {
    expect(parseDateOnly('2027-02-30')).toBeNull();
    expect(parseDateOnly('27-01-01')).toBeNull();
    expect(parseDateOnly('2027-02-28')?.toISOString()).toBe('2027-02-28T00:00:00.000Z');
  });

  it("derives today's date in the hotel timezone", () => {
    const instant = new Date('2027-01-01T23:30:00Z');
    expect(hotelToday(instant, 'UTC').toISOString().slice(0, 10)).toBe('2027-01-01');
    expect(hotelToday(instant, 'Asia/Kolkata').toISOString().slice(0, 10)).toBe('2027-01-02');
  });
});

describe('stay rules', () => {
  const today = d('2027-01-10');

  it('rejects past check-in and check-out not after check-in', () => {
    expect(() => assertValidStay(d('2027-01-09'), d('2027-01-12'), today)).toThrow(/past/);
    expect(() => assertValidStay(d('2027-01-12'), d('2027-01-12'), today)).toThrow(/after check-in/);
    expect(() => assertValidStay(d('2027-01-12'), d('2027-01-11'), today)).toThrow(/after check-in/);
    expect(() => assertValidStay(d('2027-01-10'), d('2027-01-11'), today)).not.toThrow();
  });

  it('enforces capacity per room', () => {
    expect(fitsCapacity(2, 2, 1)).toBe(true);
    expect(fitsCapacity(2, 3, 1)).toBe(false);
    expect(fitsCapacity(2, 3, 2)).toBe(true);
  });
});

describe('reservation lifecycle', () => {
  it('only allows forward transitions', () => {
    expect(canTransition('Pending', 'Confirmed')).toBe(true);
    expect(canTransition('Confirmed', 'CheckedIn')).toBe(true);
    expect(canTransition('CheckedIn', 'CheckedOut')).toBe(true);
    expect(canTransition('Pending', 'CheckedIn')).toBe(false);
    expect(canTransition('CheckedIn', 'Cancelled')).toBe(false);
    expect(canTransition('CheckedOut', 'Confirmed')).toBe(false);
    expect(canTransition('Cancelled', 'Confirmed')).toBe(false);
  });

  it('lets guests cancel only before the arrival day', () => {
    const stay = { status: 'Confirmed' as const, checkIn: d('2027-01-10'), checkOut: d('2027-01-12') };
    expect(canGuestCancel(stay, d('2027-01-09'))).toBe(true);
    expect(canGuestCancel(stay, d('2027-01-10'))).toBe(false);
    expect(canGuestCancel({ ...stay, status: 'CheckedIn' }, d('2027-01-09'))).toBe(false);
  });

  it('allows check-in only for confirmed stays within the stay window', () => {
    const stay = { status: 'Confirmed' as const, checkIn: d('2027-01-10'), checkOut: d('2027-01-12') };
    expect(canCheckIn(stay, d('2027-01-09'))).toBe(false);
    expect(canCheckIn(stay, d('2027-01-10'))).toBe(true);
    expect(canCheckIn(stay, d('2027-01-12'))).toBe(false);
    expect(canCheckIn({ ...stay, status: 'Pending' }, d('2027-01-10'))).toBe(false);
  });
});
