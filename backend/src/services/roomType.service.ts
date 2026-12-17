import type { QueryFilter, SortOrder } from 'mongoose';
import { runInTransaction, isDuplicateKeyError } from '../db/transaction';
import { RoomTypeModel, type RoomType } from '../models/roomType.model';
import type { PaginationMeta, RoomTypeDto } from '../types/api';
import { addDays, formatDateOnly, hotelToday } from '../utils/dates';
import { conflict, notFound } from '../utils/errors';
import { buildMeta, toSkip } from '../utils/pagination';
import { bookingRules } from '../config/env';
import type {
  CreateRoomTypeInput,
  ListRoomTypesQuery,
  RoomTypeSort,
  UpdateRoomTypeInput,
} from '../validation/roomType.schemas';
import { maxBookedByRoomType, touchBookableNights } from './inventory.service';
import { toRoomTypeDto } from './mappers';

/** Every sort ends with _id so pages are stable even when the primary key ties. */
const SORTS: Record<RoomTypeSort, Record<string, SortOrder>> = {
  price_asc: { pricePerNightCents: 1, _id: 1 },
  price_desc: { pricePerNightCents: -1, _id: 1 },
  name_asc: { name: 1, _id: 1 },
  capacity_desc: { capacity: -1, _id: 1 },
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listRoomTypes(
  query: ListRoomTypesQuery,
  { includeInactive }: { includeInactive: boolean },
): Promise<{ items: RoomTypeDto[]; meta: PaginationMeta }> {
  const filter: QueryFilter<RoomType> = {};
  if (!includeInactive) filter.isActive = true;
  else if (query.isActive !== undefined) filter.isActive = query.isActive;
  if (query.minCapacity) filter.capacity = { $gte: query.minCapacity };
  if (query.q) filter.name = { $regex: escapeRegex(query.q), $options: 'i' };

  const [docs, total] = await Promise.all([
    RoomTypeModel.find(filter).sort(SORTS[query.sort]).skip(toSkip(query)).limit(query.limit).lean(),
    RoomTypeModel.countDocuments(filter),
  ]);
  return { items: docs.map(toRoomTypeDto), meta: buildMeta(query, total) };
}

export async function getRoomType(id: string, { includeInactive }: { includeInactive: boolean }) {
  const doc = await RoomTypeModel.findById(id).lean();
  if (!doc || (!includeInactive && !doc.isActive)) throw notFound('Room type');
  return toRoomTypeDto(doc);
}

export async function createRoomType(input: CreateRoomTypeInput): Promise<RoomTypeDto> {
  try {
    const doc = await RoomTypeModel.create({ ...input, imageUrl: input.imageUrl ?? null });
    return toRoomTypeDto(doc);
  } catch (err) {
    if (isDuplicateKeyError(err, 'name')) throw conflict('DUPLICATE', 'A room type with this name already exists');
    throw err;
  }
}

export async function updateRoomType(id: string, input: UpdateRoomTypeInput): Promise<RoomTypeDto> {
  try {
    const doc = await RoomTypeModel.findByIdAndUpdate(id, { $set: input }, { returnDocument: 'after', runValidators: true }).lean();
    if (!doc) throw notFound('Room type');
    return toRoomTypeDto(doc);
  } catch (err) {
    if (isDuplicateKeyError(err, 'name')) throw conflict('DUPLICATE', 'A room type with this name already exists');
    throw err;
  }
}

/**
 * Deactivating hides the type from guests and blocks new bookings; existing reservations are
 * honoured. It does not touch inventory so it never conflicts with existing stays.
 */
export async function setRoomTypeActive(id: string, isActive: boolean): Promise<RoomTypeDto> {
  const doc = await RoomTypeModel.findByIdAndUpdate(id, { $set: { isActive } }, { returnDocument: 'after' }).lean();
  if (!doc) throw notFound('Room type');
  return toRoomTypeDto(doc);
}

/**
 * Changes the number of physical rooms. Reducing below what is already booked on any future
 * night is rejected (that would be overbooking). Runs in a transaction that also writes every
 * bookable night row so it serialises against in-flight bookings (see touchBookableNights).
 */
export async function setInventory(id: string, totalInventory: number): Promise<RoomTypeDto> {
  return runInTransaction(async (session) => {
    const roomType = await RoomTypeModel.findById(id).session(session);
    if (!roomType) throw notFound('Room type');
    if (totalInventory === roomType.totalInventory) return toRoomTypeDto(roomType);

    const today = hotelToday();
    if (totalInventory < roomType.totalInventory) {
      const horizonEnd = addDays(today, bookingRules.bookingHorizonDays + 1);
      const maxBooked = (await maxBookedByRoomType([roomType._id], today, horizonEnd, session)).get(
        roomType._id.toString(),
      ) ?? 0;
      if (totalInventory < maxBooked) {
        throw conflict(
          'INVENTORY_BELOW_BOOKED',
          `Cannot reduce inventory to ${totalInventory}: ${maxBooked} rooms are already booked on at least one upcoming night`,
          { maxBooked, from: formatDateOnly(today) },
        );
      }
      await touchBookableNights(session, roomType._id, today);
    }

    roomType.totalInventory = totalInventory;
    await roomType.save({ session });
    return toRoomTypeDto(roomType);
  });
}
