import { ReservationModel } from '../models/reservation.model';
import { RoomTypeModel } from '../models/roomType.model';
import type { DashboardDto } from '../types/api';
import { formatDateOnly, hotelToday } from '../utils/dates';

/** All counts are index-backed ({status, checkIn} / {status, checkOut}) and run in parallel. */
export async function getDashboard(): Promise<DashboardDto> {
  const today = hotelToday();
  const [arrivalsToday, departuresToday, inHouse, pendingReservations, rooms] = await Promise.all([
    ReservationModel.countDocuments({ status: { $in: ['Pending', 'Confirmed'] }, checkIn: today }),
    // Includes overdue departures so nothing slips through the cracks.
    ReservationModel.countDocuments({ status: 'CheckedIn', checkOut: { $lte: today } }),
    ReservationModel.aggregate<{ rooms: number; guests: number }>([
      { $match: { status: 'CheckedIn' } },
      { $group: { _id: null, rooms: { $sum: '$roomCount' }, guests: { $sum: '$guestCount' } } },
    ]),
    ReservationModel.countDocuments({ status: 'Pending' }),
    RoomTypeModel.aggregate<{ total: number }>([
      { $match: { isActive: true } },
      { $group: { _id: null, total: { $sum: '$totalInventory' } } },
    ]),
  ]);
  return {
    date: formatDateOnly(today),
    arrivalsToday,
    departuresToday,
    occupiedRooms: inHouse[0]?.rooms ?? 0,
    inHouseGuests: inHouse[0]?.guests ?? 0,
    totalActiveRooms: rooms[0]?.total ?? 0,
    pendingReservations,
  };
}
