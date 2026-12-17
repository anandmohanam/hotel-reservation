import type { ReservationStatus } from '../types/domain';

/**
 * Reservation state machine.
 *
 *   Pending ──► Confirmed ──► CheckedIn ──► CheckedOut
 *      │            │
 *      └────────────┴──► Cancelled
 *
 * Inventory is reserved when the reservation is created (Pending already holds rooms), so
 * confirming can never overbook. Cancelled/CheckedOut are terminal.
 */
export const ALLOWED_TRANSITIONS: Readonly<Record<ReservationStatus, readonly ReservationStatus[]>> = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['CheckedIn', 'Cancelled'],
  CheckedIn: ['CheckedOut'],
  CheckedOut: [],
  Cancelled: [],
};

export function canTransition(from: ReservationStatus, to: ReservationStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

interface StayState {
  status: ReservationStatus;
  checkIn: Date;
  checkOut: Date;
}

/** Guests may cancel a Pending/Confirmed reservation up to the day before arrival. */
export function canGuestCancel(r: StayState, today: Date): boolean {
  return (r.status === 'Pending' || r.status === 'Confirmed') && today < r.checkIn;
}

/** Staff may cancel any not-yet-arrived reservation (e.g. no-shows on the arrival day). */
export function canStaffCancel(r: StayState): boolean {
  return r.status === 'Pending' || r.status === 'Confirmed';
}

/** Check-in only for confirmed stays, from the arrival date until the last night. */
export function canCheckIn(r: StayState, today: Date): boolean {
  return r.status === 'Confirmed' && r.checkIn <= today && today < r.checkOut;
}

export function canCheckOut(r: StayState): boolean {
  return r.status === 'CheckedIn';
}
