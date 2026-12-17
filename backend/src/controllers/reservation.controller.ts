import { currentUser } from '../middleware/auth';
import { validated } from '../middleware/validate';
import * as reservations from '../services/reservation.service';
import { badRequest } from '../utils/errors';
import { sendOk } from '../utils/respond';
import { idParams } from '../validation/common';
import {
  createReservationBody,
  idempotencyKeyHeader,
  myReservationsQuery,
  noteBody,
} from '../validation/reservation.schemas';

export const create = validated({ body: createReservationBody }, async ({ body }, req, res) => {
  const key = idempotencyKeyHeader.safeParse(req.get('Idempotency-Key'));
  if (!key.success) throw badRequest('VALIDATION_ERROR', 'Idempotency-Key must be 8-100 characters');
  const result = await reservations.createReservation(currentUser(req), body, key.data);
  // 201 for a new reservation, 200 when replaying a previous identical request.
  res.setHeader('Idempotent-Replayed', String(result.replayed));
  sendOk(res, result.reservation, result.replayed ? 200 : 201);
});

export const listMine = validated({ query: myReservationsQuery }, async ({ query }, req, res) => {
  const { items, meta } = await reservations.listMyReservations(currentUser(req).id, query);
  sendOk(res, items, 200, meta);
});

/** Owner or staff only — enforced in the service. */
export const getOne = validated({ params: idParams }, async ({ params }, req, res) => {
  sendOk(res, await reservations.getReservation(params.id, currentUser(req)));
});

export const cancel = validated({ params: idParams, body: noteBody }, async ({ params, body }, req, res) => {
  sendOk(res, await reservations.transitionReservation(params.id, 'Cancelled', currentUser(req), body.note));
});
