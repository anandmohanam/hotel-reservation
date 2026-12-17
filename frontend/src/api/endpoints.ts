import type {
  AuthResponse,
  AvailabilityResult,
  CreateReservationPayload,
  CreateRoomTypePayload,
  Dashboard,
  PageParams,
  Quote,
  Reservation,
  ReservationStatus,
  RoomType,
  RoomTypePayload,
  RoomTypeSort,
  StaffReservationFilters,
  StayParams,
  User,
} from '../types/api';
import { http } from './client';

/** One typed function per backend endpoint. Components never build URLs themselves. */

export const authApi = {
  login: (email: string, password: string) => http.post<AuthResponse>('/auth/login', { email, password }),
  register: (name: string, email: string, password: string) =>
    http.post<AuthResponse>('/auth/register', { name, email, password }),
  me: () => http.get<User>('/auth/me'),
  logout: () => http.post<{ loggedOut: boolean }>('/auth/logout'),
  logoutAll: () => http.post<{ loggedOut: boolean; revokedSessions: number }>('/auth/logout-all'),
};

export const roomTypeApi = {
  list: (params: PageParams & { sort?: RoomTypeSort; minCapacity?: number }) =>
    http.getPage<RoomType>('/room-types', { ...params }),
  get: (id: string) => http.get<RoomType>(`/room-types/${id}`),
};

export const availabilityApi = {
  search: (params: StayParams & PageParams) => http.getPage<AvailabilityResult>('/availability', { ...params }),
  quote: (roomTypeId: string, params: StayParams) => http.get<Quote>('/availability/quote', { roomTypeId, ...params }),
};

export const reservationApi = {
  create: (payload: CreateReservationPayload, idempotencyKey: string) =>
    http.post<Reservation>('/reservations', payload, { 'Idempotency-Key': idempotencyKey }),
  mine: (params: PageParams & { status?: ReservationStatus }) => http.getPage<Reservation>('/reservations/mine', { ...params }),
  get: (id: string) => http.get<Reservation>(`/reservations/${id}`),
  cancel: (id: string) => http.post<Reservation>(`/reservations/${id}/cancel`),
};

export const staffApi = {
  dashboard: () => http.get<Dashboard>('/staff/dashboard'),

  roomTypes: (params: PageParams & { isActive?: boolean; q?: string; sort?: RoomTypeSort }) =>
    http.getPage<RoomType>('/staff/room-types', { ...params }),
  createRoomType: (payload: CreateRoomTypePayload) => http.post<RoomType>('/staff/room-types', payload),
  updateRoomType: (id: string, payload: Partial<RoomTypePayload>) => http.patch<RoomType>(`/staff/room-types/${id}`, payload),
  setRoomTypeActive: (id: string, isActive: boolean) => http.patch<RoomType>(`/staff/room-types/${id}/status`, { isActive }),
  setInventory: (id: string, totalInventory: number) =>
    http.patch<RoomType>(`/staff/room-types/${id}/inventory`, { totalInventory }),

  reservations: (filters: StaffReservationFilters) => http.getPage<Reservation>('/staff/reservations', { ...filters }),
  reservation: (id: string) => http.get<Reservation>(`/staff/reservations/${id}`),
  updateStatus: (id: string, status: ReservationStatus, note?: string) =>
    http.patch<Reservation>(`/staff/reservations/${id}/status`, { status, note }),

  arrivals: (params: PageParams) => http.getPage<Reservation>('/staff/front-desk/arrivals', { ...params }),
  inHouse: (params: PageParams) => http.getPage<Reservation>('/staff/front-desk/in-house', { ...params }),
  checkIn: (id: string) => http.post<Reservation>(`/staff/front-desk/${id}/check-in`),
  checkOut: (id: string) => http.post<Reservation>(`/staff/front-desk/${id}/check-out`),
};
