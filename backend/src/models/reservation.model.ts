import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { RESERVATION_STATUSES, type ReservationStatus } from '../types/domain';

export interface StatusHistoryEntry {
  status: ReservationStatus;
  at: Date;
  by: Types.ObjectId | null;
  note: string | null;
}

export interface Reservation {
  _id: Types.ObjectId;
  reference: string;
  guest: Types.ObjectId;
  /** Denormalised snapshot so staff can search by guest without a $lookup on every list query. */
  guestName: string;
  guestEmail: string;
  roomType: Types.ObjectId;
  roomTypeName: string;
  checkIn: Date;
  checkOut: Date;
  nights: number;
  guestCount: number;
  roomCount: number;
  /** Price at booking time. Later price changes never alter existing reservations. */
  pricePerNightCents: number;
  totalAmountCents: number;
  currency: string;
  status: ReservationStatus;
  specialRequests: string | null;
  /** Client-supplied key so a retried POST never creates a second reservation. */
  idempotencyKey: string | null;
  statusHistory: StatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const statusHistorySchema = new Schema<StatusHistoryEntry>(
  {
    status: { type: String, enum: RESERVATION_STATUSES, required: true },
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, default: null },
  },
  { _id: false },
);

const reservationSchema = new Schema<Reservation>(
  {
    reference: { type: String, required: true },
    guest: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    guestName: { type: String, required: true },
    guestEmail: { type: String, required: true, lowercase: true },
    roomType: { type: Schema.Types.ObjectId, ref: 'RoomType', required: true },
    roomTypeName: { type: String, required: true },
    checkIn: { type: Date, required: true },
    checkOut: { type: Date, required: true },
    nights: { type: Number, required: true, min: 1 },
    guestCount: { type: Number, required: true, min: 1 },
    roomCount: { type: Number, required: true, min: 1 },
    pricePerNightCents: { type: Number, required: true, min: 0 },
    totalAmountCents: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true },
    status: { type: String, enum: RESERVATION_STATUSES, required: true },
    specialRequests: { type: String, default: null, maxlength: 1000 },
    idempotencyKey: { type: String, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },
  },
  { timestamps: true },
);

// Lookup by reference at the front desk.
reservationSchema.index({ reference: 1 }, { unique: true });
// "My reservations": guest's list, newest first, stable via _id.
reservationSchema.index({ guest: 1, createdAt: -1, _id: -1 });
// Duplicate-submit protection, scoped per guest. Partial so null keys don't collide.
reservationSchema.index(
  { guest: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
// Staff filters: status + date range (arrivals by checkIn, departures by checkOut).
reservationSchema.index({ status: 1, checkIn: 1, _id: 1 });
reservationSchema.index({ status: 1, checkOut: 1, _id: 1 });
// Staff list default sort (newest first) and date-range filters without a status.
reservationSchema.index({ createdAt: -1, _id: -1 });
reservationSchema.index({ checkIn: 1, _id: 1 });
// Staff search by guest email prefix.
reservationSchema.index({ guestEmail: 1 });

export type ReservationDocument = HydratedDocument<Reservation>;
export const ReservationModel = model<Reservation>('Reservation', reservationSchema);
