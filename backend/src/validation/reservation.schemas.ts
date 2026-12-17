import { z } from 'zod';
import { bookingRules } from '../config/env';
import { RESERVATION_STATUSES } from '../types/domain';
import { dateOnly, objectId, pagination } from './common';

const stay = {
  checkIn: dateOnly,
  checkOut: dateOnly,
  guestCount: z.coerce.number().int().min(1).max(100),
  roomCount: z.coerce.number().int().min(1).max(bookingRules.maxRoomsPerReservation).default(1),
};

export const availabilityQuery = z.object({ ...stay, ...pagination });
export const quoteQuery = z.object({ ...stay, roomTypeId: objectId });

/**
 * Note what is NOT accepted: price, total, status, guest id. Those are derived on the server.
 * Unknown keys are stripped by zod, so a client sending `totalAmountCents` has no effect.
 */
export const createReservationBody = z.object({
  roomTypeId: objectId,
  checkIn: dateOnly,
  checkOut: dateOnly,
  guestCount: z.number().int().min(1).max(100),
  roomCount: z.number().int().min(1).max(bookingRules.maxRoomsPerReservation).default(1),
  specialRequests: z.string().trim().max(1000).optional(),
});

export const idempotencyKeyHeader = z.string().trim().min(8).max(100).optional();

export const RESERVATION_SORTS = ['createdAt_desc', 'checkIn_asc', 'checkIn_desc'] as const;
export type ReservationSort = (typeof RESERVATION_SORTS)[number];

export const myReservationsQuery = z.object({
  ...pagination,
  status: z.enum(RESERVATION_STATUSES).optional(),
});

export const staffReservationsQuery = z
  .object({
    ...pagination,
    status: z.enum(RESERVATION_STATUSES).optional(),
    dateField: z.enum(['checkIn', 'checkOut', 'createdAt']).default('checkIn'),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    /** Reservation reference (HR-XXXX) or guest email prefix. */
    q: z.string().trim().max(100).optional(),
    sort: z.enum(RESERVATION_SORTS).default('createdAt_desc'),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: '"from" must be on or before "to"' });

export const updateStatusBody = z.object({
  status: z.enum(RESERVATION_STATUSES),
  note: z.string().trim().max(500).optional(),
});

export const frontDeskQuery = z.object({ ...pagination, date: dateOnly.optional() });
export const noteBody = z.object({ note: z.string().trim().max(500).optional() }).default({});

export type CreateReservationInput = z.output<typeof createReservationBody>;
export type StaffReservationsQuery = z.output<typeof staffReservationsQuery>;
