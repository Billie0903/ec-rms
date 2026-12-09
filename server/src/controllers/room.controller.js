import * as service from '../services/room.service.js';
import { created, ok } from '../utils/response.js';

export async function overview(req, res) {
  ok(res, await service.overview());
}

export async function createRoom(req, res) {
  created(res, await service.createRoom(req.valid.body, req.user, req.ip));
}

export async function updateRoom(req, res) {
  ok(res, await service.updateRoom(req.valid.params.id, req.valid.body, req.user, req.ip));
}

export async function updateBed(req, res) {
  ok(res, await service.updateBed(req.valid.params.id, req.valid.body, req.user, req.ip));
}

export async function saveSettings(req, res) {
  ok(res, await service.saveSettings(req.valid.body, req.user, req.ip));
}

export async function place(req, res) {
  ok(res, await service.place(req.valid.params.id, req.valid.body, req.user, req.ip));
}

export async function history(req, res) {
  ok(res, await service.history(req.valid.params.id));
}
