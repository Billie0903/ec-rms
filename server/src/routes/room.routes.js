import { Router } from 'express';
import * as rooms from '../controllers/room.controller.js';
import { authenticate, requirePermission as can } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { idParam } from '../validators/common.js';
import { createRoomSchema, placementSchema, settingsSchema, updateBedSchema, updateRoomSchema } from '../validators/room.validator.js';

/** /rooms: the room map (all staff) and room setup (Admin). */
export const roomRoutes = Router();
roomRoutes.use(authenticate);
roomRoutes.get('/', can('rooms.read'), rooms.overview);
roomRoutes.post('/', can('rooms.manage'), validate({ body: createRoomSchema }), rooms.createRoom);
roomRoutes.patch('/:id', can('rooms.manage'), validate({ params: idParam, body: updateRoomSchema }), rooms.updateRoom);

/** /beds/:id: take a bed out of service or back. */
export const bedRoutes = Router();
bedRoutes.use(authenticate);
bedRoutes.patch('/:id', can('rooms.manage'), validate({ params: idParam, body: updateBedSchema }), rooms.updateBed);

/** /settings: room limit and licensed capacity. */
export const settingsRoutes = Router();
settingsRoutes.use(authenticate);
settingsRoutes.put('/', can('rooms.manage'), validate({ body: settingsSchema }), rooms.saveSettings);

/** /residents/:id/placement: put a resident in a bed or move them. Shares the /residents mount. */
export const residentPlacementRoutes = Router();
residentPlacementRoutes.post('/:id/placement', authenticate, can('placement.write'), validate({ params: idParam, body: placementSchema }), rooms.place);
residentPlacementRoutes.get('/:id/placements', authenticate, can('rooms.read'), validate({ params: idParam }), rooms.history);
