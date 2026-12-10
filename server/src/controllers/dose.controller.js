import * as service from '../services/dose.service.js';
import { ok } from '../utils/response.js';

export async function checklist(req, res) {
  const { date, nurseId } = req.valid.query;
  ok(res, await service.checklist({ date, nurseId: nurseId === 'me' ? req.user.id : nurseId }));
}

export async function forResident(req, res) {
  ok(res, await service.checklist({ date: req.valid.query.date, residentId: req.valid.params.id }));
}

export async function record(req, res) {
  ok(res, await service.record(req.valid.params.id, req.valid.body, req.user, req.ip));
}
