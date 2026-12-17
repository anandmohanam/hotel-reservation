import { validated } from '../middleware/validate';
import * as availability from '../services/availability.service';
import { sendOk } from '../utils/respond';
import { availabilityQuery, quoteQuery } from '../validation/reservation.schemas';

export const search = validated({ query: availabilityQuery }, async ({ query }, _req, res) => {
  const { items, meta } = await availability.searchAvailability(query);
  sendOk(res, items, 200, meta);
});

export const quote = validated({ query: quoteQuery }, async ({ query }, _req, res) => {
  sendOk(res, await availability.getQuote(query.roomTypeId, query));
});
