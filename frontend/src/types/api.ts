/** Mirror of backend/src/types/api.ts — the API contract between the two apps. */

export type UserRole = 'guest' | 'staff' | 'admin';
export type ReservationStatus = 'Pending' | 'Confirmed' | 'CheckedIn' | 'CheckedOut' | 'Cancelled';
export const RESERVATION_STATUSES: ReservationStatus[] = ['Pending', 'Confirmed', 'CheckedIn', 'CheckedOut', 'Cancelled'];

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

export interface Paginated<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
  csrfToken: string;
}

export interface RoomType {
  id: string;
  name: string;
  description: string;
  capacity: number;
  facilities: string[];
  pricePerNightCents: number;
  currency: string;
  totalInventory: number;
  isActive: boolean;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AvailabilityResult {
  roomType: RoomType;
  availableRooms: number;
  isAvailable: boolean;
  nights: number;
  pricePerNightCents: number;
  totalAmountCents: number;
}

export interface Quote {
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

export interface StatusHistoryEntry {
  status: ReservationStatus;
  at: string;
  by: string | null;
  note: string | null;
}

export interface Reservation {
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
  statusHistory: StatusHistoryEntry[];
  canCancel: boolean;
  allowedTransitions: ReservationStatus[];
  createdAt: string;
  updatedAt: string;
}

export interface Dashboard {
  date: string;
  arrivalsToday: number;
  departuresToday: number;
  occupiedRooms: number;
  inHouseGuests: number;
  totalActiveRooms: number;
  pendingReservations: number;
}

// ---- Request payloads ----

export interface StayParams {
  checkIn: string;
  checkOut: string;
  guestCount: number;
  roomCount: number;
}

export interface PageParams {
  page: number;
  limit: number;
}

export interface CreateReservationPayload extends StayParams {
  roomTypeId: string;
  specialRequests?: string;
}

export interface RoomTypePayload {
  name: string;
  description: string;
  capacity: number;
  facilities: string[];
  pricePerNightCents: number;
  imageUrl: string | null;
}

export interface CreateRoomTypePayload extends RoomTypePayload {
  totalInventory: number;
  isActive: boolean;
}

export type RoomTypeSort = 'price_asc' | 'price_desc' | 'name_asc' | 'capacity_desc';
export type ReservationSort = 'createdAt_desc' | 'checkIn_asc' | 'checkIn_desc';

export interface StaffReservationFilters extends PageParams {
  status?: ReservationStatus;
  dateField?: 'checkIn' | 'checkOut' | 'createdAt';
  from?: string;
  to?: string;
  q?: string;
  sort?: ReservationSort;
}
