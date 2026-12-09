import { z } from 'zod';
import { optionalText } from './common.js';

// Keep in sync with client/src/validation/room.js
export const ROOM_TYPES = ['vip', 'standard', 'special_care'];
export const MAX_BEDS_PER_ROOM = 8;

const roomFields = {
  code: z.string().trim().toUpperCase()
    .min(1, 'Enter the room code.').max(20, 'Room code must be at most 20 characters.')
    .regex(/^[\p{L}\d]+$/u, 'Use letters and numbers only, like A201.'),
  name: optionalText(100),
  roomType: z.enum(ROOM_TYPES, { error: 'Choose a room type.' }),
  floor: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().min(0).max(20).nullable().optional()),
  zone: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() || null : v), z.string().max(10).nullable().optional()),
  note: optionalText(255),
  // 0 is allowed for a room whose purpose is not confirmed yet (no beds).
  bedCount: z.coerce.number().int().min(0, 'Beds must be between 0 and 8.').max(MAX_BEDS_PER_ROOM, 'A room has at most 8 beds.'),
};

export const createRoomSchema = z.object(roomFields);

export const updateRoomSchema = z.object({
  ...roomFields,
  status: z.enum(['open', 'closed']).optional(),
}).partial();

export const updateBedSchema = z.object({
  status: z.enum(['in_service', 'out_of_service']).optional(),
  note: optionalText(255),
}).refine((d) => d.status !== undefined || d.note !== undefined, 'Nothing to change.');

export const settingsSchema = z.object({
  maxRooms: z.coerce.number().int().min(1, 'At least 1 room.').max(200).optional(),
  licensedCapacity: z.coerce.number().int().min(1, 'At least 1 resident.').max(1000).optional(),
  nurseTarget: z.coerce.number().int().min(1, 'At least 1 resident per nurse.').max(30, 'At most 30 residents per nurse.').optional(),
});

export const placementSchema = z.object({
  bedId: z.coerce.number().int().positive('Choose a bed.'),
  note: optionalText(255),
  acknowledgeGenderMix: z.boolean().optional().default(false),
});
