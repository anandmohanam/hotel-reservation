import { RoomTypeModel } from '../models/roomType.model';
import { UserModel } from '../models/user.model';
import { createUser } from '../services/auth.service';
import { logger } from '../utils/logger';

const ROOM_TYPES = [
  {
    name: 'Standard Queen',
    description: 'A cosy room with a queen bed, work desk and city views. Ideal for solo travellers or couples.',
    capacity: 2,
    facilities: ['Queen bed', 'Wi-Fi', 'Air conditioning', 'TV', 'Shower'],
    pricePerNightCents: 9900,
    totalInventory: 10,
  },
  {
    name: 'Deluxe King',
    description: 'Spacious king room with a seating area, rain shower and complimentary breakfast.',
    capacity: 2,
    facilities: ['King bed', 'Wi-Fi', 'Breakfast included', 'Rain shower', 'Minibar'],
    pricePerNightCents: 15900,
    totalInventory: 6,
  },
  {
    name: 'Family Suite',
    description: 'Two-room suite with a king bed and two singles, kitchenette and a large lounge for the whole family.',
    capacity: 4,
    facilities: ['King bed', '2 single beds', 'Kitchenette', 'Wi-Fi', 'Bathtub', 'Sofa'],
    pricePerNightCents: 24900,
    totalInventory: 3,
  },
  {
    name: 'Penthouse',
    description: 'Top-floor penthouse with panoramic terrace, private lounge access and butler service.',
    capacity: 3,
    facilities: ['King bed', 'Private terrace', 'Lounge access', 'Butler service', 'Jacuzzi'],
    pricePerNightCents: 59900,
    totalInventory: 1,
  },
];

/** Idempotent: safe to run repeatedly. */
export async function seedDatabase(admin: { email: string; password: string }): Promise<void> {
  if (!(await UserModel.exists({ email: admin.email.toLowerCase() }))) {
    await createUser({ name: 'Hotel Admin', email: admin.email.toLowerCase(), password: admin.password }, 'admin');
    logger.info({ email: admin.email }, 'seeded admin user');
  }
  if (!(await UserModel.exists({ email: 'guest@hotel.local' }))) {
    await createUser({ name: 'Demo Guest', email: 'guest@hotel.local', password: 'guest12345' }, 'guest');
    logger.info('seeded demo guest guest@hotel.local / guest12345');
  }
  if ((await RoomTypeModel.estimatedDocumentCount()) === 0) {
    await RoomTypeModel.insertMany(ROOM_TYPES);
    logger.info({ count: ROOM_TYPES.length }, 'seeded room types');
  }
}
