import * as notifications from '../services/notification.service.js';
import * as calls from '../services/call.service.js';
import { created, ok } from '../utils/response.js';

// ---------- Staff, per resident ----------

export async function sendNotification(req, res) {
  created(res, await notifications.send(req.valid.params.id, req.valid.body, req.user, req.ip));
}

export async function listSent(req, res) {
  ok(res, await notifications.listForResident(req.valid.params.id));
}

export async function callOverview(req, res) {
  ok(res, await calls.overview(req.valid.params.id));
}

export async function logCall(req, res) {
  created(res, await calls.log(req.valid.params.id, req.valid.body, req.user, req.ip));
}

// ---------- Everyone: their own notifications ----------

export async function inbox(req, res) {
  const { rows, meta } = await notifications.inbox(req.user, req.valid.query);
  ok(res, rows, meta);
}

export async function unreadCount(req, res) {
  ok(res, await notifications.unreadCount(req.user));
}

export async function markRead(req, res) {
  ok(res, await notifications.markRead(req.valid.params.id, req.user));
}

export async function markAllRead(req, res) {
  ok(res, await notifications.markAllRead(req.user));
}
