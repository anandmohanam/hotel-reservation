import { Schema, model, type Types } from 'mongoose';

/**
 * Inventory ledger: one document per (room type, night) holding how many rooms are booked.
 *
 * This is the concurrency boundary for bookings. A reservation increments `booked` on every
 * night of its stay inside one transaction, using a conditional filter
 * `booked <= totalInventory - roomCount`. Two transactions touching the same night document
 * cannot both commit (MongoDB raises a WriteConflict for the loser, which is retried and then
 * re-evaluates the condition against the committed value), so overbooking is impossible.
 *
 * Documents are created lazily (upsert) the first time a night is booked, so the collection only
 * grows with nights that actually have bookings.
 */
export interface RoomNight {
  _id: Types.ObjectId;
  roomType: Types.ObjectId;
  /** UTC midnight of the night (the date the guest sleeps there). */
  date: Date;
  booked: number;
  /** Bumped by inventory changes so they conflict with concurrent bookings (see inventory.service). */
  version: number;
}

const roomNightSchema = new Schema<RoomNight>(
  {
    roomType: { type: Schema.Types.ObjectId, ref: 'RoomType', required: true },
    date: { type: Date, required: true },
    booked: { type: Number, required: true, default: 0, min: 0 },
    version: { type: Number, required: true, default: 0 },
  },
  { timestamps: false, versionKey: false },
);

// Unique key for upserts + range scans "nights of room type X between A and B".
roomNightSchema.index({ roomType: 1, date: 1 }, { unique: true });
// Availability search across all room types for a date range.
roomNightSchema.index({ date: 1, roomType: 1 });

export const RoomNightModel = model<RoomNight>('RoomNight', roomNightSchema);
