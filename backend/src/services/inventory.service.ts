import type { ClientSession, Types } from 'mongoose';
import { bookingRules } from '../config/env';
import { RoomNightModel } from '../models/roomNight.model';
import { addDays, eachNight, formatDateOnly } from '../utils/dates';
import { AppError, conflict } from '../utils/errors';

/**
 * Atomically reserves `roomCount` rooms on every night in [checkIn, checkOut).
 * MUST be called inside a transaction: if any night is full the caller aborts and every
 * increment made here is rolled back, so a reservation is all-or-nothing.
 */
export async function reserveNights(
  session: ClientSession,
  roomTypeId: Types.ObjectId,
  checkIn: Date,
  checkOut: Date,
  roomCount: number,
  totalInventory: number,
): Promise<void> {
  const nights = eachNight(checkIn, checkOut);

  // 1) Make sure a ledger row exists for each night (no-op for rows that already exist).
  await RoomNightModel.bulkWrite(
    nights.map((date) => ({
      updateOne: {
        filter: { roomType: roomTypeId, date },
        update: { $setOnInsert: { booked: 0, version: 0 } },
        upsert: true,
      },
    })),
    { session, ordered: false },
  );

  // 2) Conditional increment: only nights that still have room for `roomCount` match.
  const result = await RoomNightModel.updateMany(
    {
      roomType: roomTypeId,
      date: { $gte: checkIn, $lt: checkOut },
      booked: { $lte: totalInventory - roomCount },
    },
    { $inc: { booked: roomCount } },
    { session },
  );

  if (result.modifiedCount !== nights.length) {
    // Read committed state *outside* the transaction: inside it we'd see our own (about to be
    // rolled back) increments and report free nights as full.
    const full = await RoomNightModel.find(
      { roomType: roomTypeId, date: { $gte: checkIn, $lt: checkOut }, booked: { $gt: totalInventory - roomCount } },
      { date: 1 },
    )
      .sort({ date: 1 })
      .lean();
    throw conflict('ROOM_UNAVAILABLE', 'Not enough rooms are available for the selected dates', {
      unavailableNights: full.map((n) => formatDateOnly(n.date)),
    });
  }
}

/**
 * Returns rooms to inventory for [from, to). The `booked >= roomCount` guard makes it impossible
 * to drive a counter negative; a mismatch means the ledger is inconsistent and the transaction
 * is aborted rather than silently corrupting counts.
 */
export async function releaseNights(
  session: ClientSession,
  roomTypeId: Types.ObjectId,
  from: Date,
  to: Date,
  roomCount: number,
): Promise<void> {
  const expected = eachNight(from, to).length;
  if (expected === 0) return;
  const result = await RoomNightModel.updateMany(
    { roomType: roomTypeId, date: { $gte: from, $lt: to }, booked: { $gte: roomCount } },
    { $inc: { booked: -roomCount } },
    { session },
  );
  if (result.modifiedCount !== expected) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Inventory ledger mismatch while releasing rooms');
  }
}

/** Highest number of booked rooms on any night in [from, to) per room type. */
export async function maxBookedByRoomType(
  roomTypeIds: Types.ObjectId[],
  from: Date,
  to: Date,
  session?: ClientSession,
): Promise<Map<string, number>> {
  const rows = await RoomNightModel.aggregate<{ _id: Types.ObjectId; maxBooked: number }>(
    [
      { $match: { roomType: { $in: roomTypeIds }, date: { $gte: from, $lt: to } } },
      { $group: { _id: '$roomType', maxBooked: { $max: '$booked' } } },
    ],
    { session },
  );
  return new Map(rows.map((r) => [r._id.toString(), r.maxBooked]));
}

/**
 * Called inside the inventory-change transaction when inventory is *reduced*.
 *
 * A booking transaction reads `totalInventory` from its snapshot and writes night rows. If staff
 * reduce inventory concurrently, the booking might still use the old total. Writing (bumping
 * `version` on) every night row a booking could possibly touch makes the two transactions write
 * the same documents, so MongoDB forces one of them to abort and retry with fresh data.
 * Rows beyond the booking horizon can't be booked, so the touch is bounded (~1 row per day).
 */
export async function touchBookableNights(session: ClientSession, roomTypeId: Types.ObjectId, today: Date) {
  const nights = eachNight(today, addDays(today, bookingRules.bookingHorizonDays + 1));
  await RoomNightModel.bulkWrite(
    nights.map((date) => ({
      updateOne: {
        filter: { roomType: roomTypeId, date },
        update: { $setOnInsert: { booked: 0 }, $inc: { version: 1 } },
        upsert: true,
      },
    })),
    { session, ordered: false },
  );
}
