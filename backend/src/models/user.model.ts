import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { USER_ROLES, type UserRole } from '../types/domain';

export interface User {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<User>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // Stored lower-cased; the unique index is the authority for "email already registered".
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, default: 'guest', required: true },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true });

export type UserDocument = HydratedDocument<User>;
export const UserModel = model<User>('User', userSchema);
