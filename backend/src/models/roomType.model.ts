import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface RoomType {
  _id: Types.ObjectId;
  name: string;
  description: string;
  /** Max guests per room. */
  capacity: number;
  facilities: string[];
  /** Integer minor units (cents). */
  pricePerNightCents: number;
  /** Number of physical rooms of this type. */
  totalInventory: number;
  isActive: boolean;
  imageUrl?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const roomTypeSchema = new Schema<RoomType>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    capacity: { type: Number, required: true, min: 1, max: 20 },
    facilities: { type: [String], default: [] },
    pricePerNightCents: { type: Number, required: true, min: 0, validate: Number.isInteger },
    totalInventory: { type: Number, required: true, min: 0, validate: Number.isInteger },
    isActive: { type: Boolean, default: true },
    imageUrl: { type: String, default: null },
  },
  { timestamps: true },
);

// Unique, case-insensitive names so staff cannot create two "Deluxe King" types.
roomTypeSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
// Guest listing: active types sorted by price (with _id as a stable tie-breaker).
roomTypeSchema.index({ isActive: 1, pricePerNightCents: 1, _id: 1 });

export type RoomTypeDocument = HydratedDocument<RoomType>;
export const RoomTypeModel = model<RoomType>('RoomType', roomTypeSchema);
