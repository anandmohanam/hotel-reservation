import { env } from '../config/env';
import { RoomTypeModel, type RoomType } from '../models/roomType.model';
import type { AvailabilityResultDto, PaginationMeta, QuoteDto } from '../types/api';
import { formatDateOnly, hotelToday } from '../utils/dates';
import { notFound } from '../utils/errors';
import { buildMeta, toSkip, type PageRequest } from '../utils/pagination';
import { calculateQuote } from '../utils/pricing';
import { maxBookedByRoomType } from './inventory.service';
import { toRoomTypeDto } from './mappers';
import { assertValidStay, fitsCapacity } from './stayRules';

export interface StayQuery {
  checkIn: Date;
  checkOut: Date;
  guestCount: number;
  roomCount: number;
}

/** Rooms free on *every* night of the range = inventory minus the busiest night. */
function availableFor(roomType: RoomType, maxBooked: Map<string, number>): number {
  return Math.max(0, roomType.totalInventory - (maxBooked.get(roomType._id.toString()) ?? 0));
}

/**
 * Availability search. Capacity filtering happens in the DB query (before pagination); the
 * per-night availability for the returned page is computed with one aggregation over the
 * night ledger, so cost is O(page size x nights), independent of total reservation count.
 *
 * Note: this is a read-only snapshot used for display. The authoritative check happens again,
 * atomically, when the reservation is created.
 */
export async function searchAvailability(
  query: StayQuery & PageRequest,
): Promise<{ items: AvailabilityResultDto[]; meta: PaginationMeta }> {
  assertValidStay(query.checkIn, query.checkOut, hotelToday());
  const minCapacity = Math.ceil(query.guestCount / query.roomCount);
  const filter = { isActive: true, capacity: { $gte: minCapacity } };

  const [roomTypes, total] = await Promise.all([
    RoomTypeModel.find(filter).sort({ pricePerNightCents: 1, _id: 1 }).skip(toSkip(query)).limit(query.limit).lean(),
    RoomTypeModel.countDocuments(filter),
  ]);
  const maxBooked = await maxBookedByRoomType(
    roomTypes.map((r) => r._id),
    query.checkIn,
    query.checkOut,
  );

  const items = roomTypes.map((rt): AvailabilityResultDto => {
    const availableRooms = availableFor(rt, maxBooked);
    const quote = calculateQuote(rt.pricePerNightCents, query.checkIn, query.checkOut, query.roomCount);
    return {
      roomType: toRoomTypeDto(rt),
      availableRooms,
      isAvailable: availableRooms >= query.roomCount,
      nights: quote.nights,
      pricePerNightCents: quote.pricePerNightCents,
      totalAmountCents: quote.totalAmountCents,
    };
  });
  return { items, meta: buildMeta(query, total) };
}

/** Server-side price + availability preview for the booking page. */
export async function getQuote(roomTypeId: string, query: StayQuery): Promise<QuoteDto> {
  assertValidStay(query.checkIn, query.checkOut, hotelToday());
  const rt = await RoomTypeModel.findOne({ _id: roomTypeId, isActive: true }).lean();
  if (!rt) throw notFound('Room type');

  const maxBooked = await maxBookedByRoomType([rt._id], query.checkIn, query.checkOut);
  const availableRooms = availableFor(rt, maxBooked);
  const quote = calculateQuote(rt.pricePerNightCents, query.checkIn, query.checkOut, query.roomCount);
  return {
    roomTypeId: rt._id.toString(),
    checkIn: formatDateOnly(query.checkIn),
    checkOut: formatDateOnly(query.checkOut),
    guestCount: query.guestCount,
    ...quote,
    availableRooms,
    isAvailable: availableRooms >= query.roomCount && fitsCapacity(rt.capacity, query.guestCount, query.roomCount),
    currency: env.CURRENCY,
  };
}
