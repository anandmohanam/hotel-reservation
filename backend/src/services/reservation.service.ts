import type { QueryFilter, SortOrder } from 'mongoose';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { isDuplicateKeyError, runInTransaction } from '../db/transaction';
import { isStaff } from '../middleware/auth';
import { ReservationModel, type Reservation } from '../models/reservation.model';
import { RoomTypeModel } from '../models/roomType.model';
import type { PaginationMeta, ReservationDto } from '../types/api';
import type { AuthUser, ReservationStatus } from '../types/domain';
import { addDays, hotelToday } from '../utils/dates';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { buildMeta, toSkip, type PageRequest } from '../utils/pagination';
import { calculateQuote } from '../utils/pricing';
import { generateReference } from '../utils/reference';
import type { CreateReservationInput, ReservationSort, StaffReservationsQuery } from '../validation/reservation.schemas';
import { releaseNights, reserveNights } from './inventory.service';
import { toReservationDto } from './mappers';
import { canCheckIn, canGuestCancel, canStaffCancel, canTransition } from './reservationLifecycle';
import { assertValidStay, fitsCapacity } from './stayRules';

export interface CreateReservationResult {
  reservation: ReservationDto;
  /** true when an Idempotency-Key matched an earlier request and that reservation was returned. */
  replayed: boolean;
}

function samePayload(r: Reservation, input: CreateReservationInput): boolean {
  return (
    r.roomType.toString() === input.roomTypeId &&
    r.checkIn.getTime() === input.checkIn.getTime() &&
    r.checkOut.getTime() === input.checkOut.getTime() &&
    r.guestCount === input.guestCount &&
    r.roomCount === input.roomCount
  );
}

async function findByIdempotencyKey(guestId: string, key: string, input: CreateReservationInput) {
  const existing = await ReservationModel.findOne({ guest: guestId, idempotencyKey: key }).lean();
  if (!existing) return null;
  if (!samePayload(existing, input)) {
    throw new AppError(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different booking');
  }
  return existing;
}

/**
 * Creates a reservation. Everything that matters — owner, price, nights, total, status and
 * availability — is decided here, never taken from the client.
 *
 * Concurrency: the inventory reservation and the reservation insert happen in ONE transaction.
 * When several requests compete for the last room, exactly one commits; the others either see
 * the full night (409 ROOM_UNAVAILABLE) or hit a WriteConflict, retry, and then see it full.
 */
export async function createReservation(
  user: AuthUser,
  input: CreateReservationInput,
  idempotencyKey?: string,
): Promise<CreateReservationResult> {
  const today = hotelToday();
  assertValidStay(input.checkIn, input.checkOut, today);

  if (idempotencyKey) {
    const existing = await findByIdempotencyKey(user.id, idempotencyKey, input);
    if (existing) return { reservation: toReservationDto(existing, today), replayed: true };
  }

  for (let attempt = 1; ; attempt++) {
    try {
      const created = await runInTransaction(async (session) => {
        const roomType = await RoomTypeModel.findById(input.roomTypeId).session(session).lean();
        if (!roomType) throw notFound('Room type');
        if (!roomType.isActive) throw conflict('ROOM_TYPE_INACTIVE', 'This room type is not available for booking');
        if (!fitsCapacity(roomType.capacity, input.guestCount, input.roomCount)) {
          throw badRequest(
            'CAPACITY_EXCEEDED',
            `${roomType.name} holds up to ${roomType.capacity} guests per room; ` +
              `${input.guestCount} guests need more rooms or a larger room type`,
          );
        }

        const quote = calculateQuote(roomType.pricePerNightCents, input.checkIn, input.checkOut, input.roomCount);
        await reserveNights(session, roomType._id, input.checkIn, input.checkOut, input.roomCount, roomType.totalInventory);

        const status: ReservationStatus = env.AUTO_CONFIRM_RESERVATIONS ? 'Confirmed' : 'Pending';
        const now = new Date();
        const [doc] = await ReservationModel.create(
          [
            {
              reference: generateReference(),
              guest: new Types.ObjectId(user.id),
              guestName: user.name,
              guestEmail: user.email,
              roomType: roomType._id,
              roomTypeName: roomType.name,
              checkIn: input.checkIn,
              checkOut: input.checkOut,
              nights: quote.nights,
              guestCount: input.guestCount,
              roomCount: input.roomCount,
              pricePerNightCents: quote.pricePerNightCents,
              totalAmountCents: quote.totalAmountCents,
              currency: env.CURRENCY,
              status,
              specialRequests: input.specialRequests ?? null,
              idempotencyKey: idempotencyKey ?? null,
              statusHistory: [{ status, at: now, by: new Types.ObjectId(user.id), note: 'Reservation created' }],
            },
          ],
          { session },
        );
        if (!doc) throw new Error('Reservation insert returned no document');
        return doc;
      });
      return { reservation: toReservationDto(created, today), replayed: false };
    } catch (err) {
      // Two identical submissions raced past the pre-check: return the one that won.
      if (idempotencyKey && isDuplicateKeyError(err, 'idempotencyKey')) {
        const existing = await findByIdempotencyKey(user.id, idempotencyKey, input);
        if (existing) return { reservation: toReservationDto(existing, today), replayed: true };
      }
      // Astronomically unlikely reference collision: try again with a fresh reference.
      if (isDuplicateKeyError(err, 'reference') && attempt < 3) continue;
      throw err;
    }
  }
}

async function loadAccessible(id: string, actor: AuthUser) {
  const reservation = await ReservationModel.findById(id).lean();
  if (!reservation) throw notFound('Reservation');
  if (!isStaff(actor) && reservation.guest.toString() !== actor.id) throw forbidden();
  return reservation;
}

export async function getReservation(id: string, actor: AuthUser): Promise<ReservationDto> {
  return toReservationDto(await loadAccessible(id, actor));
}

/**
 * Applies a status change atomically. The reservation is re-read inside the transaction and the
 * update is conditional on the status we validated (`{ _id, status: from }`), so two concurrent
 * cancellations can never release inventory twice.
 */
export async function transitionReservation(
  id: string,
  to: ReservationStatus,
  actor: AuthUser,
  note?: string,
): Promise<ReservationDto> {
  const staff = isStaff(actor);
  if (!staff && to !== 'Cancelled') throw forbidden('Guests can only cancel reservations');

  return runInTransaction(async (session) => {
    const r = await ReservationModel.findById(id).session(session).lean();
    if (!r) throw notFound('Reservation');
    if (!staff && r.guest.toString() !== actor.id) throw forbidden();

    const today = hotelToday();
    if (!canTransition(r.status, to)) {
      throw conflict('INVALID_STATUS_TRANSITION', `Cannot change a ${r.status} reservation to ${to}`, {
        from: r.status,
        to,
      });
    }

    switch (to) {
      case 'Cancelled': {
        const allowed = staff ? canStaffCancel(r) : canGuestCancel(r, today);
        if (!allowed) {
          throw conflict(
            'CANCELLATION_NOT_ALLOWED',
            'Reservations can be cancelled online until the day before arrival. Please contact the front desk.',
          );
        }
        await releaseNights(session, r.roomType, r.checkIn, r.checkOut, r.roomCount);
        break;
      }
      case 'CheckedIn': {
        if (!canCheckIn(r, today)) {
          throw conflict('CHECK_IN_NOT_ALLOWED', 'Check-in is only possible from the arrival date until the last night of the stay');
        }
        break;
      }
      case 'CheckedOut': {
        // Early departure: give back the nights that will no longer be used.
        if (today < r.checkOut) {
          const from = today > r.checkIn ? today : r.checkIn;
          await releaseNights(session, r.roomType, from, r.checkOut, r.roomCount);
        }
        break;
      }
      case 'Confirmed':
      case 'Pending':
        break;
    }

    const updated = await ReservationModel.findOneAndUpdate(
      { _id: r._id, status: r.status },
      {
        $set: { status: to },
        $push: { statusHistory: { status: to, at: new Date(), by: new Types.ObjectId(actor.id), note: note ?? null } },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw conflict('INVALID_STATUS_TRANSITION', 'The reservation was changed by someone else, please reload');
    return toReservationDto(updated, today);
  });
}

const SORTS: Record<ReservationSort, Record<string, SortOrder>> = {
  createdAt_desc: { createdAt: -1, _id: -1 },
  checkIn_asc: { checkIn: 1, _id: 1 },
  checkIn_desc: { checkIn: -1, _id: -1 },
};

async function paginate(
  filter: QueryFilter<Reservation>,
  sort: Record<string, SortOrder>,
  page: PageRequest,
): Promise<{ items: ReservationDto[]; meta: PaginationMeta }> {
  const [docs, total] = await Promise.all([
    ReservationModel.find(filter).sort(sort).skip(toSkip(page)).limit(page.limit).lean(),
    ReservationModel.countDocuments(filter),
  ]);
  const today = hotelToday();
  return { items: docs.map((d) => toReservationDto(d, today)), meta: buildMeta(page, total) };
}

export function listMyReservations(userId: string, query: PageRequest & { status?: ReservationStatus }) {
  const filter: QueryFilter<Reservation> = { guest: new Types.ObjectId(userId) };
  if (query.status) filter.status = query.status;
  return paginate(filter, SORTS.createdAt_desc, query);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function listAllReservations(query: StaffReservationsQuery) {
  const filter: QueryFilter<Reservation> = {};
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    const range: { $gte?: Date; $lt?: Date } = {};
    if (query.from) range.$gte = query.from;
    // `to` is inclusive for the user; expressed as < next day so it also works for createdAt timestamps.
    if (query.to) range.$lt = addDays(query.to, 1);
    filter[query.dateField] = range;
  }
  if (query.q) {
    const q = query.q.trim();
    if (/^HR-/i.test(q)) filter.reference = q.toUpperCase();
    // Anchored prefix regex can use the guestEmail index.
    else filter.guestEmail = { $regex: `^${escapeRegex(q.toLowerCase())}` };
  }
  return paginate(filter, SORTS[query.sort], query);
}

/** Confirmed stays that can be checked in on `date` (includes late arrivals still within their stay). */
export function listArrivals(date: Date, page: PageRequest) {
  return paginate({ status: 'Confirmed', checkIn: { $lte: date }, checkOut: { $gt: date } }, { checkIn: 1, _id: 1 }, page);
}

/** Guests currently in house, soonest departure first. */
export function listInHouse(page: PageRequest) {
  return paginate({ status: 'CheckedIn' }, { checkOut: 1, _id: 1 }, page);
}
