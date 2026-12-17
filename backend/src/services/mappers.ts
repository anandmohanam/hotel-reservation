import type { Reservation } from '../models/reservation.model';
import type { RoomType } from '../models/roomType.model';
import type { User } from '../models/user.model';
import { env } from '../config/env';
import type { ReservationDto, RoomTypeDto, UserDto } from '../types/api';
import { formatDateOnly, hotelToday } from '../utils/dates';
import { ALLOWED_TRANSITIONS, canGuestCancel } from './reservationLifecycle';

export function toUserDto(u: User): UserDto {
  return { id: u._id.toString(), name: u.name, email: u.email, role: u.role, createdAt: u.createdAt.toISOString() };
}

export function toRoomTypeDto(r: RoomType): RoomTypeDto {
  return {
    id: r._id.toString(),
    name: r.name,
    description: r.description,
    capacity: r.capacity,
    facilities: r.facilities,
    pricePerNightCents: r.pricePerNightCents,
    currency: env.CURRENCY,
    totalInventory: r.totalInventory,
    isActive: r.isActive,
    imageUrl: r.imageUrl ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export function toReservationDto(r: Reservation, today: Date = hotelToday()): ReservationDto {
  return {
    id: r._id.toString(),
    reference: r.reference,
    guest: { id: r.guest.toString(), name: r.guestName, email: r.guestEmail },
    roomType: { id: r.roomType.toString(), name: r.roomTypeName },
    checkIn: formatDateOnly(r.checkIn),
    checkOut: formatDateOnly(r.checkOut),
    nights: r.nights,
    guestCount: r.guestCount,
    roomCount: r.roomCount,
    pricePerNightCents: r.pricePerNightCents,
    totalAmountCents: r.totalAmountCents,
    currency: r.currency,
    status: r.status,
    specialRequests: r.specialRequests ?? null,
    statusHistory: r.statusHistory.map((h) => ({
      status: h.status,
      at: h.at.toISOString(),
      by: h.by ? h.by.toString() : null,
      note: h.note ?? null,
    })),
    canCancel: canGuestCancel(r, today),
    allowedTransitions: [...ALLOWED_TRANSITIONS[r.status]],
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
