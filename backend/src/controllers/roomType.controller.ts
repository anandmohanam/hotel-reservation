import { validated } from '../middleware/validate';
import * as roomTypes from '../services/roomType.service';
import { sendOk } from '../utils/respond';
import { idParams } from '../validation/common';
import {
  createRoomTypeBody,
  listRoomTypesQuery,
  setActiveBody,
  setInventoryBody,
  updateRoomTypeBody,
} from '../validation/roomType.schemas';

// ---- Public (guest-facing): active room types only ----

export const listPublic = validated({ query: listRoomTypesQuery }, async ({ query }, _req, res) => {
  const { items, meta } = await roomTypes.listRoomTypes(query, { includeInactive: false });
  sendOk(res, items, 200, meta);
});

export const getPublic = validated({ params: idParams }, async ({ params }, _req, res) => {
  sendOk(res, await roomTypes.getRoomType(params.id, { includeInactive: false }));
});

// ---- Staff ----

export const listAll = validated({ query: listRoomTypesQuery }, async ({ query }, _req, res) => {
  const { items, meta } = await roomTypes.listRoomTypes(query, { includeInactive: true });
  sendOk(res, items, 200, meta);
});

export const getAny = validated({ params: idParams }, async ({ params }, _req, res) => {
  sendOk(res, await roomTypes.getRoomType(params.id, { includeInactive: true }));
});

export const create = validated({ body: createRoomTypeBody }, async ({ body }, _req, res) => {
  sendOk(res, await roomTypes.createRoomType(body), 201);
});

export const update = validated({ params: idParams, body: updateRoomTypeBody }, async ({ params, body }, _req, res) => {
  sendOk(res, await roomTypes.updateRoomType(params.id, body));
});

export const setActive = validated({ params: idParams, body: setActiveBody }, async ({ params, body }, _req, res) => {
  sendOk(res, await roomTypes.setRoomTypeActive(params.id, body.isActive));
});

export const setInventory = validated(
  { params: idParams, body: setInventoryBody },
  async ({ params, body }, _req, res) => {
    sendOk(res, await roomTypes.setInventory(params.id, body.totalInventory));
  },
);
