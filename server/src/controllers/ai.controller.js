import * as ai from '../services/aiSummary.service.js';
import { ok } from '../utils/response.js';

export const status = (req, res) => ok(res, ai.status());
export const forStaff = async (req, res) => ok(res, await ai.forStaff(req.valid.params.id, req.valid.body, req.user, req.ip));
export const weeklyDraft = async (req, res) => ok(res, await ai.weeklyDraft(req.valid.params.id, req.valid.body, req.user, req.ip));
export const forRelative = async (req, res) => ok(res, await ai.forRelative(req.valid.params.id, req.user, req.ip));
