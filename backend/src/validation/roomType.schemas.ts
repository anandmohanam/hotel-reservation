import { z } from 'zod';
import { pagination, queryBoolean } from './common';

export const ROOM_TYPE_SORTS = ['price_asc', 'price_desc', 'name_asc', 'capacity_desc'] as const;
export type RoomTypeSort = (typeof ROOM_TYPE_SORTS)[number];

const facilities = z.array(z.string().trim().min(1).max(50)).max(30);
const imageUrl = z.url().max(500).nullable();

export const createRoomTypeBody = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10).max(2000),
  capacity: z.number().int().min(1).max(20),
  facilities: facilities.default([]),
  pricePerNightCents: z.number().int().min(0).max(100_000_000),
  totalInventory: z.number().int().min(0).max(10_000),
  isActive: z.boolean().default(true),
  imageUrl: imageUrl.optional(),
});

/** Inventory and active flag have dedicated endpoints because they have their own safety checks. */
export const updateRoomTypeBody = createRoomTypeBody
  .omit({ totalInventory: true, isActive: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const setActiveBody = z.object({ isActive: z.boolean() });
export const setInventoryBody = z.object({ totalInventory: z.number().int().min(0).max(10_000) });

export const listRoomTypesQuery = z.object({
  ...pagination,
  sort: z.enum(ROOM_TYPE_SORTS).default('price_asc'),
  minCapacity: z.coerce.number().int().min(1).max(20).optional(),
  q: z.string().trim().max(100).optional(),
  /** Staff only; ignored on the public endpoint. */
  isActive: queryBoolean.optional(),
});

export type CreateRoomTypeInput = z.infer<typeof createRoomTypeBody>;
export type UpdateRoomTypeInput = z.infer<typeof updateRoomTypeBody>;
export type ListRoomTypesQuery = z.infer<typeof listRoomTypesQuery>;
