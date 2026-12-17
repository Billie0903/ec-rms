import * as service from '../services/assignment.service.js';
import { ok } from '../utils/response.js';

export async function overview(req, res) {
  ok(res, await service.overview());
}

export async function assignResident(req, res) {
  ok(res, await service.assignResident(req.valid.params.id, req.valid.body, req.user, req.ip));
}

export async function assignRoom(req, res) {
  ok(res, await service.assignRoom(req.valid.params.id, req.valid.body, req.user, req.ip));
}

export async function nurses(req, res) {
  ok(res, await service.nurseOptions());
}

export async function assignMany(req, res) {
  ok(res, await service.assignMany(req.valid.body, req.user, req.ip));
}
