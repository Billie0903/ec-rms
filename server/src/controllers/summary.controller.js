import { ok, created } from '../utils/response.js';
import * as summaryService from '../services/summary.service.js';

export async function list(req, res) {
  ok(res, await summaryService.listForResident(req.valid.params.id));
}

export async function create(req, res) {
  created(res, await summaryService.createForResident(req.valid.params.id, req.user.id, req.valid.body, req.ip));
}

export async function update(req, res) {
  ok(res, await summaryService.updateSummary(req.valid.params.id, req.user.id, req.valid.body, req.ip));
}
