import { describe, expect, it } from 'vitest';
import { ReservationModel } from '../../src/models/reservation.model';
import { RoomNightModel } from '../../src/models/roomNight.model';
import { api, createTestRoomType, createTestUser, day, useTestDatabase } from '../helpers';

useTestDatabase();

function book(auth: Record<string, string>, body: Record<string, unknown>, idempotencyKey?: string) {
  const req = api().post('/api/reservations').set(auth);
  if (idempotencyKey) req.set('Idempotency-Key', idempotencyKey);
  return req.send(body);
}

describe('creating reservations', () => {
  it('calculates nights and total on the server and ignores client-sent price/status/owner', async () => {
    const guest = await createTestUser();
    const other = await createTestUser();
    const room = await createTestRoomType({ pricePerNightCents: 12_500, totalInventory: 5, capacity: 2 });

    const res = await book(guest.auth, {
      roomTypeId: room.id,
      checkIn: day(5),
      checkOut: day(8),
      guestCount: 3,
      roomCount: 2,
      totalAmountCents: 1,
      pricePerNightCents: 1,
      status: 'CheckedIn',
      guest: other.user.id,
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      nights: 3,
      roomCount: 2,
      pricePerNightCents: 12_500,
      totalAmountCents: 12_500 * 3 * 2,
      status: 'Pending',
      guest: { id: guest.user.id },
    });
    expect(res.body.data.reference).toMatch(/^HR-[A-Z0-9]{8}$/);
  });

  it('keeps the price snapshot when the room price later changes', async () => {
    const guest = await createTestUser();
    const staff = await createTestUser('staff');
    const room = await createTestRoomType({ pricePerNightCents: 10_000, totalInventory: 2 });
    const created = await book(guest.auth, { roomTypeId: room.id, checkIn: day(3), checkOut: day(4), guestCount: 1 });

    await api().patch(`/api/staff/room-types/${room.id}`).set(staff.auth).send({ pricePerNightCents: 99_999 }).expect(200);

    const fetched = await api().get(`/api/reservations/${created.body.data.id}`).set(guest.auth).expect(200);
    expect(fetched.body.data.totalAmountCents).toBe(10_000);
  });

  it.each([
    ['check-in in the past', { checkIn: day(-1), checkOut: day(2) }, /past/],
    ['check-out not after check-in', { checkIn: day(3), checkOut: day(3) }, /after check-in/],
    ['malformed date', { checkIn: '2027-02-30', checkOut: day(3) }, /Invalid date/],
  ])('rejects %s', async (_label, dates, message) => {
    const guest = await createTestUser();
    const room = await createTestRoomType();
    const res = await book(guest.auth, { roomTypeId: room.id, guestCount: 1, ...dates });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(message);
  });

  it('rejects guest count above room capacity', async () => {
    const guest = await createTestUser();
    const room = await createTestRoomType({ capacity: 2, totalInventory: 3 });
    const res = await book(guest.auth, { roomTypeId: room.id, checkIn: day(2), checkOut: day(3), guestCount: 3 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CAPACITY_EXCEEDED');
  });

  it('rejects bookings for inactive room types', async () => {
    const guest = await createTestUser();
    const room = await createTestRoomType({ isActive: false });
    const res = await book(guest.auth, { roomTypeId: room.id, checkIn: day(2), checkOut: day(3), guestCount: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ROOM_TYPE_INACTIVE');
  });

  it('requires authentication', async () => {
    const room = await createTestRoomType();
    const res = await api().post('/api/reservations').send({ roomTypeId: room.id, checkIn: day(2), checkOut: day(3), guestCount: 1 });
    expect(res.status).toBe(401);
  });
});

describe('availability and overbooking', () => {
  it('rejects an overlapping booking when inventory is exhausted, but allows back-to-back stays', async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    const room = await createTestRoomType({ totalInventory: 1 });

    await book(a.auth, { roomTypeId: room.id, checkIn: day(10), checkOut: day(13), guestCount: 1 }).expect(201);

    const overlap = await book(b.auth, { roomTypeId: room.id, checkIn: day(12), checkOut: day(15), guestCount: 1 });
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe('ROOM_UNAVAILABLE');
    expect(overlap.body.error.details.unavailableNights).toEqual([day(12)]);

    // Check-out day of one stay is the check-in day of the next: no overlap.
    await book(b.auth, { roomTypeId: room.id, checkIn: day(13), checkOut: day(15), guestCount: 1 }).expect(201);

    // A failed booking must not leave partial increments behind (transaction rollback).
    const nights = await RoomNightModel.find({ roomType: room._id }).sort({ date: 1 }).lean();
    expect(nights.map((n) => n.booked)).toEqual([1, 1, 1, 1, 1]);
  });

  it('reports availability for the whole date range in search', async () => {
    const guest = await createTestUser();
    const room = await createTestRoomType({ totalInventory: 2, capacity: 2 });
    await book(guest.auth, { roomTypeId: room.id, checkIn: day(5), checkOut: day(6), guestCount: 1 }).expect(201);
    await book(guest.auth, { roomTypeId: room.id, checkIn: day(5), checkOut: day(6), guestCount: 1 }).expect(201);

    const res = await api().get('/api/availability').query({ checkIn: day(4), checkOut: day(7), guestCount: 2 }).expect(200);
    expect(res.body.meta).toMatchObject({ page: 1, total: 1 });
    expect(res.body.data[0]).toMatchObject({ availableRooms: 0, isAvailable: false, nights: 3 });

    const later = await api().get('/api/availability').query({ checkIn: day(6), checkOut: day(7), guestCount: 2 }).expect(200);
    expect(later.body.data[0]).toMatchObject({ availableRooms: 2, isAvailable: true });

    // Room types that can't hold the party are filtered out in the DB query (before pagination).
    const tooMany = await api().get('/api/availability').query({ checkIn: day(6), checkOut: day(7), guestCount: 3 }).expect(200);
    expect(tooMany.body.meta.total).toBe(0);
  });
});

describe('simultaneous booking attempts', () => {
  it('lets exactly one of many concurrent requests take the last room', async () => {
    const room = await createTestRoomType({ totalInventory: 1 });
    const guests = await Promise.all(Array.from({ length: 10 }, () => createTestUser()));

    const results = await Promise.all(
      guests.map((g) => book(g.auth, { roomTypeId: room.id, checkIn: day(20), checkOut: day(23), guestCount: 1 })),
    );
    const statuses = results.map((r) => r.status).sort();

    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(9);
    for (const r of results.filter((r) => r.status === 409)) expect(r.body.error.code).toBe('ROOM_UNAVAILABLE');

    expect(await ReservationModel.countDocuments({ roomType: room._id })).toBe(1);
    const nights = await RoomNightModel.find({ roomType: room._id }).lean();
    expect(nights).toHaveLength(3);
    expect(nights.every((n) => n.booked === 1)).toBe(true);
  });

  it('never exceeds inventory with partially overlapping concurrent stays', async () => {
    const room = await createTestRoomType({ totalInventory: 3 });
    const guests = await Promise.all(Array.from({ length: 12 }, () => createTestUser()));

    await Promise.all(
      guests.map((g, i) =>
        book(g.auth, { roomTypeId: room.id, checkIn: day(30 + (i % 3)), checkOut: day(33 + (i % 3)), guestCount: 1 }),
      ),
    );

    const nights = await RoomNightModel.find({ roomType: room._id }).lean();
    expect(Math.max(...nights.map((n) => n.booked))).toBeLessThanOrEqual(3);

    // Ledger must agree with the actual reservations for every night.
    const reservations = await ReservationModel.find({ roomType: room._id }).lean();
    for (const night of nights) {
      const occupying = reservations.filter((r) => r.checkIn <= night.date && night.date < r.checkOut).length;
      expect(night.booked).toBe(occupying);
    }
  });

  it('treats a retried request with the same Idempotency-Key as the same booking', async () => {
    const guest = await createTestUser();
    const room = await createTestRoomType({ totalInventory: 5 });
    const body = { roomTypeId: room.id, checkIn: day(4), checkOut: day(6), guestCount: 1 };

    const results = await Promise.all([1, 2, 3].map(() => book(guest.auth, body, 'retry-key-123')));
    const ids = new Set(results.map((r) => r.body.data.id));

    expect(ids.size).toBe(1);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await ReservationModel.countDocuments({})).toBe(1);
    expect((await RoomNightModel.findOne({ roomType: room._id }).lean())?.booked).toBe(1);

    const reused = await book(guest.auth, { ...body, guestCount: 2 }, 'retry-key-123');
    expect(reused.status).toBe(422);
  });
});

describe('authorization', () => {
  it("prevents a guest from viewing or cancelling another guest's reservation", async () => {
    const owner = await createTestUser();
    const intruder = await createTestUser();
    const staff = await createTestUser('staff');
    const room = await createTestRoomType({ totalInventory: 2 });
    const created = await book(owner.auth, { roomTypeId: room.id, checkIn: day(5), checkOut: day(6), guestCount: 1 });
    const id = created.body.data.id;

    expect((await api().get(`/api/reservations/${id}`).set(intruder.auth)).status).toBe(403);
    expect((await api().post(`/api/reservations/${id}/cancel`).set(intruder.auth)).status).toBe(403);
    expect((await api().get(`/api/reservations/${id}`).set(staff.auth)).status).toBe(200);

    const mine = await api().get('/api/reservations/mine').set(intruder.auth).expect(200);
    expect(mine.body.data).toHaveLength(0);
  });

  it('blocks guests and anonymous users from staff endpoints', async () => {
    const guest = await createTestUser();
    expect((await api().get('/api/staff/reservations')).status).toBe(401);
    expect((await api().get('/api/staff/reservations').set(guest.auth)).status).toBe(403);
    expect((await api().post('/api/staff/room-types').set(guest.auth).send({})).status).toBe(403);
  });

  it('does not let registration choose a role', async () => {
    const res = await api()
      .post('/api/auth/register')
      .send({ name: 'Sneaky', email: 'sneaky@test.local', password: 'password123', role: 'admin' })
      .expect(201);
    expect(res.body.data.user.role).toBe('guest');
  });
});

describe('status lifecycle', () => {
  async function setup(checkInOffset = 0) {
    const guest = await createTestUser();
    const staff = await createTestUser('staff');
    const room = await createTestRoomType({ totalInventory: 1 });
    const created = await book(guest.auth, {
      roomTypeId: room.id,
      checkIn: day(checkInOffset),
      checkOut: day(checkInOffset + 2),
      guestCount: 1,
    }).expect(201);
    return { guest, staff, room, id: created.body.data.id as string };
  }

  it('runs Pending -> Confirmed -> CheckedIn -> CheckedOut', async () => {
    const { staff, id } = await setup(0);
    await api().patch(`/api/staff/reservations/${id}/status`).set(staff.auth).send({ status: 'Confirmed' }).expect(200);
    const inRes = await api().post(`/api/staff/front-desk/${id}/check-in`).set(staff.auth).expect(200);
    expect(inRes.body.data.status).toBe('CheckedIn');
    const outRes = await api().post(`/api/staff/front-desk/${id}/check-out`).set(staff.auth).expect(200);
    expect(outRes.body.data.status).toBe('CheckedOut');
    expect(outRes.body.data.statusHistory.map((h: { status: string }) => h.status)).toEqual([
      'Pending',
      'Confirmed',
      'CheckedIn',
      'CheckedOut',
    ]);
  });

  it('rejects invalid transitions', async () => {
    const { staff, id } = await setup(3);
    const skip = await api().post(`/api/staff/front-desk/${id}/check-out`).set(staff.auth);
    expect(skip.status).toBe(409);
    expect(skip.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    await api().patch(`/api/staff/reservations/${id}/status`).set(staff.auth).send({ status: 'Confirmed' }).expect(200);
    const early = await api().post(`/api/staff/front-desk/${id}/check-in`).set(staff.auth);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('CHECK_IN_NOT_ALLOWED');
  });

  it('releases inventory on cancellation exactly once', async () => {
    const { guest, room, id } = await setup(3);
    const [a, b] = await Promise.all([
      api().post(`/api/reservations/${id}/cancel`).set(guest.auth),
      api().post(`/api/reservations/${id}/cancel`).set(guest.auth),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);

    const nights = await RoomNightModel.find({ roomType: room._id }).lean();
    expect(nights.every((n) => n.booked === 0)).toBe(true);

    // The freed room can be booked again.
    const other = await createTestUser();
    await book(other.auth, { roomTypeId: room.id, checkIn: day(3), checkOut: day(5), guestCount: 1 }).expect(201);
  });

  it('does not let a guest cancel on the arrival day', async () => {
    const { guest, id } = await setup(0);
    const res = await api().post(`/api/reservations/${id}/cancel`).set(guest.auth);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CANCELLATION_NOT_ALLOWED');
  });
});

describe('inventory management', () => {
  it('refuses to reduce inventory below rooms already booked', async () => {
    const guest = await createTestUser();
    const staff = await createTestUser('staff');
    const room = await createTestRoomType({ totalInventory: 3 });
    await book(guest.auth, { roomTypeId: room.id, checkIn: day(5), checkOut: day(6), guestCount: 2, roomCount: 2 }).expect(201);

    const tooLow = await api().patch(`/api/staff/room-types/${room.id}/inventory`).set(staff.auth).send({ totalInventory: 1 });
    expect(tooLow.status).toBe(409);
    expect(tooLow.body.error.code).toBe('INVENTORY_BELOW_BOOKED');

    await api().patch(`/api/staff/room-types/${room.id}/inventory`).set(staff.auth).send({ totalInventory: 2 }).expect(200);
    const full = await book(guest.auth, { roomTypeId: room.id, checkIn: day(5), checkOut: day(6), guestCount: 1 });
    expect(full.status).toBe(409);

    const negative = await api().patch(`/api/staff/room-types/${room.id}/inventory`).set(staff.auth).send({ totalInventory: -1 });
    expect(negative.status).toBe(400);
  });
});

describe('server-side pagination', () => {
  it('paginates, filters and sorts staff reservation lists in the database', async () => {
    const guest = await createTestUser();
    const staff = await createTestUser('staff');
    const room = await createTestRoomType({ totalInventory: 10 });
    for (let i = 0; i < 5; i++) {
      await book(guest.auth, { roomTypeId: room.id, checkIn: day(i + 1), checkOut: day(i + 2), guestCount: 1 }).expect(201);
    }

    const page1 = await api().get('/api/staff/reservations').set(staff.auth).query({ page: 1, limit: 2, sort: 'checkIn_asc' }).expect(200);
    expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    expect(page1.body.data.map((r: { checkIn: string }) => r.checkIn)).toEqual([day(1), day(2)]);

    const page3 = await api().get('/api/staff/reservations').set(staff.auth).query({ page: 3, limit: 2, sort: 'checkIn_asc' }).expect(200);
    expect(page3.body.data.map((r: { checkIn: string }) => r.checkIn)).toEqual([day(5)]);

    const filtered = await api()
      .get('/api/staff/reservations')
      .set(staff.auth)
      .query({ dateField: 'checkIn', from: day(2), to: day(3), limit: 10 })
      .expect(200);
    expect(filtered.body.meta.total).toBe(2);
  });
});
