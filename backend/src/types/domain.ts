export const USER_ROLES = ['guest', 'staff', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const STAFF_ROLES: readonly UserRole[] = ['staff', 'admin'];

export const RESERVATION_STATUSES = ['Pending', 'Confirmed', 'CheckedIn', 'CheckedOut', 'Cancelled'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

/** Statuses that hold room inventory. Cancelled and CheckedOut have released it. */
export const INVENTORY_HOLDING_STATUSES: readonly ReservationStatus[] = ['Pending', 'Confirmed', 'CheckedIn'];

/** Authenticated principal attached to a request. Derived only from a verified JWT. */
export interface AuthUser {
  id: string;
  role: UserRole;
  email: string;
  name: string;
}
