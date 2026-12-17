import { currentUser } from '../middleware/auth';
import { validated } from '../middleware/validate';
import { getDashboard } from '../services/dashboard.service';
import * as reservations from '../services/reservation.service';
import { hotelToday } from '../utils/dates';
import { sendOk } from '../utils/respond';
import { idParams } from '../validation/common';
import { frontDeskQuery, noteBody, staffReservationsQuery, updateStatusBody } from '../validation/reservation.schemas';

export const dashboard = validated({}, async (_input, _req, res) => {
  sendOk(res, await getDashboard());
});

export const listReservations = validated({ query: staffReservationsQuery }, async ({ query }, _req, res) => {
  const { items, meta } = await reservations.listAllReservations(query);
  sendOk(res, items, 200, meta);
});

export const getReservation = validated({ params: idParams }, async ({ params }, req, res) => {
  sendOk(res, await reservations.getReservation(params.id, currentUser(req)));
});

export const updateStatus = validated(
  { params: idParams, body: updateStatusBody },
  async ({ params, body }, req, res) => {
    sendOk(res, await reservations.transitionReservation(params.id, body.status, currentUser(req), body.note));
  },
);

export const arrivals = validated({ query: frontDeskQuery }, async ({ query }, _req, res) => {
  const { items, meta } = await reservations.listArrivals(query.date ?? hotelToday(), query);
  sendOk(res, items, 200, meta);
});

export const inHouse = validated({ query: frontDeskQuery }, async ({ query }, _req, res) => {
  const { items, meta } = await reservations.listInHouse(query);
  sendOk(res, items, 200, meta);
});

export const checkIn = validated({ params: idParams, body: noteBody }, async ({ params, body }, req, res) => {
  sendOk(res, await reservations.transitionReservation(params.id, 'CheckedIn', currentUser(req), body.note));
});

export const checkOut = validated({ params: idParams, body: noteBody }, async ({ params, body }, req, res) => {
  sendOk(res, await reservations.transitionReservation(params.id, 'CheckedOut', currentUser(req), body.note));
});
