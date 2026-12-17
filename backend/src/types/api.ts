import type { ReservationStatus, UserRole } from './domain';

/**
 * Wire contracts. The frontend keeps a mirror of these in frontend/src/types/api.ts.
 * Every response is wrapped in ApiSuccess or ApiFailure so clients can handle them uniformly.
 */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiFailure {
  success: false;
  error: { code: string; message: string; details?: unknown };
  requestId?: string;
}

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthResponse {
  user: UserDto;
  /** Echo in the X-CSRF-Token header on state-changing requests (also set as a readable cookie). */
  csrfToken: string;
}

export interface RoomTypeDto {
  id: string;
  name: string;
  description: string;
  capacity: number;
  facilities: string[];
  pricePerNightCents: number;
  /** ISO 4217 code for all prices (hotel-wide setting). */
  currency: string;
  totalInventory: number;
  isActive: boolean;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AvailabilityResultDto {
  roomType: RoomTypeDto;
  /** Rooms of this type free on every night of the range (min over nights). */
  availableRooms: number;
  /** Whether the requested room count fits capacity and availability. */
  isAvailable: boolean;
  nights: number;
  pricePerNightCents: number;
  totalAmountCents: number;
}

export interface QuoteDto {
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  guestCount: number;
  roomCount: number;
  nights: number;
  pricePerNightCents: number;
  totalAmountCents: number;
  availableRooms: number;
  isAvailable: boolean;
  currency: string;
}

export interface StatusHistoryDto {
  status: ReservationStatus;
  at: string;
  by: string | null;
  note: string | null;
}

export interface ReservationDto {
  id: string;
  reference: string;
  guest: { id: string; name: string; email: string };
  roomType: { id: string; name: string };
  checkIn: string;
  checkOut: string;
  nights: number;
  guestCount: number;
  roomCount: number;
  pricePerNightCents: number;
  totalAmountCents: number;
  currency: string;
  status: ReservationStatus;
  specialRequests: string | null;
  statusHistory: StatusHistoryDto[];
  /** Server-computed so the UI never re-implements cancellation rules. */
  canCancel: boolean;
  /** Statuses staff may move this reservation to next (server-side state machine). */
  allowedTransitions: ReservationStatus[];
  createdAt: string;
  updatedAt: string;
}

export interface DashboardDto {
  date: string;
  arrivalsToday: number;
  departuresToday: number;
  occupiedRooms: number;
  inHouseGuests: number;
  totalActiveRooms: number;
  pendingReservations: number;
}
