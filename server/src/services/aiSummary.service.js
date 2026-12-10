import { createHash } from 'node:crypto';
import { ApiError } from '../utils/ApiError.js';
import * as aiModel from '../models/aiSummary.model.js';
import * as residentModel from '../models/resident.model.js';
import * as health from '../models/health.model.js';
import * as care from '../models/care.model.js';
import * as audit from './audit.service.js';
import { familyView, findLink } from './family.service.js';
import { aiEnabled, aiModel as modelName, generate } from './gemini.service.js';

/*
 * AI summaries (Gemini). Three kinds:
 *   staff         handover summary of the last 7–30 days, from the full record (clinical staff only)
 *   weekly_draft  a draft weekly summary for the family, from family-visible notes only; staff edit it before publishing
 *   family_*      a relative's own summary, built from exactly what their access level shows them
 * What is sent never holds the resident's name, staff or relative names, phone numbers or room.
 * Results are cached for 24 hours per set of facts, to stay inside the free quota.
 */

const NO_MARKDOWN = 'Viết văn xuôi tiếng Việt, không dùng markdown, không dùng dấu * hay #.';
const SAFETY = 'Chỉ dùng dữ liệu được cung cấp, không bịa thêm. Không chẩn đoán, không đề xuất thuốc hay thay đổi điều trị.';

const PROMPTS = {
  staff: {
    system: `Bạn hỗ trợ điều dưỡng ở một viện dưỡng lão tại Việt Nam. Hãy tóm tắt hồ sơ để bàn giao ca. ${SAFETY} ${NO_MARKDOWN}
Viết đúng ba đoạn, mỗi đoạn mở đầu bằng nhãn: "Tình hình chung:", "Cần chú ý:", "Sắp tới:". Tổng cộng tối đa 170 từ.
Trong "Cần chú ý" nêu chỉ số ngoài ngưỡng, liều thuốc bị từ chối hoặc bỏ lỡ, sự cố, thay đổi thuốc. Nếu không có gì, ghi "Không có điểm bất thường trong dữ liệu.".`,
  },
  weekly_draft: {
    system: `Bạn giúp nhân viên viện dưỡng lão viết bản tóm tắt tuần gửi gia đình. Giọng ấm áp, rõ ràng, tôn trọng; gọi người cao tuổi là "cụ".
${SAFETY} ${NO_MARKDOWN} Tối đa 120 từ, 1–2 đoạn. Nói về sinh hoạt, ăn uống, tinh thần, hoạt động và lịch sắp tới.
Không nêu con số chỉ số sức khỏe; nếu có chỉ số ngoài ngưỡng chỉ nói nhẹ nhàng rằng nhân viên đang theo dõi.`,
  },
  family: {
    system: `Bạn viết cho người nhà của một cụ đang ở viện dưỡng lão. Giọng ấm áp, dễ hiểu, không thuật ngữ y khoa; gọi người cao tuổi là "cụ".
${SAFETY} ${NO_MARKDOWN} Tối đa 130 từ. Không đưa lời khuyên y tế. Nếu có điều đáng lo, nói rằng nhân viên đang theo dõi
và gia đình có thể gọi trung tâm để hỏi thêm. Chỉ nói về những gì có trong dữ liệu.`,
  },
};

// ---------- Helpers ----------

const VITAL_LIMITS = [
  ['huyết áp', (v) => v.bpSystolic != null && (v.bpSystolic >= 140 || v.bpDiastolic >= 90 || v.bpSystolic < 90)],
  ['mạch', (v) => v.pulse != null && (v.pulse < 50 || v.pulse > 110)],
  ['nhiệt độ', (v) => v.temperatureC != null && (v.temperatureC >= 37.5 || v.temperatureC < 35.5)],
  ['SpO2', (v) => v.spo2 != null && v.spo2 < 94],
  ['đường huyết', (v) => v.bloodSugarMmol != null && (v.bloodSugarMmol < 4 || v.bloodSugarMmol > 10)],
];

function vitalLine(v) {
  const parts = [];
  if (v.bpSystolic != null) parts.push(`HA ${v.bpSystolic}/${v.bpDiastolic}`);
  if (v.pulse != null) parts.push(`mạch ${v.pulse}`);
  if (v.temperatureC != null) parts.push(`nhiệt độ ${v.temperatureC}`);
  if (v.spo2 != null) parts.push(`SpO2 ${v.spo2}%`);
  if (v.bloodSugarMmol != null) parts.push(`đường huyết ${v.bloodSugarMmol}`);
  if (v.weightKg != null) parts.push(`cân nặng ${v.weightKg} kg`);
  const out = VITAL_LIMITS.filter(([, bad]) => bad(v)).map(([name]) => name);
  return `${String(v.measuredAt || v.day).slice(0, 16)}: ${parts.join(', ')}${out.length ? ` (ngoài ngưỡng: ${out.join(', ')})` : ''}`;
}

/** Replace the resident's name and anything that looks like a phone number before text leaves the server. */
export function deidentify(text, fullName) {
  if (!text) return text;
  let out = String(text);
  const words = (fullName || '').trim().split(/\s+/).filter(Boolean);
  // Full name first, then the given name alone ("Cụ An" → "cụ").
  for (const name of [words.join(' '), words.at(-1)].filter((n) => n && n.length > 1)) {
    out = out.replace(new RegExp(`(cụ\\s+|bà\\s+|ông\\s+)?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'giu'), 'cụ');
  }
  return out.replace(/(\+?\d[\d\s.]{7,}\d)/g, '[số điện thoại]');
}

const STATUS_VI = { active: 'đang ở trung tâm', hospital: 'đang nằm viện', discharged: 'đã xuất viện', deceased: 'đã mất', archived: 'đã lưu trữ' };
const MOBILITY_VI = { independent: 'tự đi lại', walking_aid: 'cần dụng cụ hỗ trợ', wheelchair: 'xe lăn', bedridden: 'nằm tại giường' };
const RISK_VI = { low: 'thấp', medium: 'trung bình', high: 'cao' };
const DOSE_VI = { given: 'đã cho uống', refused: 'từ chối', missed: 'bỏ lỡ' };
const CATEGORY_VI = { daily: 'hằng ngày', health: 'sức khỏe', incident: 'sự cố', activity: 'hoạt động' };

const section = (title, lines) => `${title}:\n${lines.length ? lines.map((l) => `- ${l}`).join('\n') : '- (không có)'}`;
const hash = (text) => createHash('sha256').update(text).digest('hex');

// ---------- Facts (what is sent) ----------

async function staffFacts(r, days) {
  const [allergies, conditions, meds, vitals, notes, doses, changes, upcoming] = await Promise.all([
    health.listAllergies(r.id), health.listConditions(r.id), care.listMedications(r.id, { includeStopped: false }),
    care.listVitals(r.id, { days }), aiModel.notesSince(r.id, days), aiModel.dosesSince(r.id, days),
    aiModel.medicationChangesSince(r.id, days), care.listSchedules(r.id, { when: 'upcoming' }),
  ]);
  const missed = doses.filter((d) => d.status !== 'given');
  return [
    `Khoảng thời gian: ${days} ngày gần nhất.`,
    `Người cao tuổi: ${r.age} tuổi, ${r.gender === 'female' ? 'nữ' : 'nam'}, tình trạng: ${STATUS_VI[r.status] || r.status}, đi lại: ${MOBILITY_VI[r.mobilityLevel] || 'không ghi'}, nguy cơ té ngã: ${RISK_VI[r.fallRisk] || 'không ghi'}, nhận thức: ${r.cognitiveStatus || 'không ghi'}, chế độ ăn: ${r.dietNotes || 'không ghi'}.`,
    section('Dị ứng', allergies.map((a) => `${a.allergen} (${a.severity}): ${a.reaction || ''}`)),
    section('Bệnh nền', conditions.map((c) => c.name)),
    section('Thuốc đang dùng', meds.map((m) => `${m.name} ${m.dosage || ''} lúc ${(m.timesOfDay || []).join(', ')}`)),
    section('Thay đổi thuốc trong kỳ', changes.map((m) => `${m.name} ${m.dosage || ''}: bắt đầu ${m.startDate}${m.endDate ? `, ngừng ${m.endDate}` : ''}`)),
    `Liều thuốc đã ghi: ${doses.length}, trong đó cho uống ${doses.length - missed.length}, từ chối hoặc bỏ lỡ ${missed.length}.`,
    section('Liều từ chối hoặc bỏ lỡ', missed.map((d) => `${d.scheduledFor} ${d.name}: ${DOSE_VI[d.status] || d.status}${d.note ? ` (${deidentify(d.note, r.fullName)})` : ''}`)),
    section('Chỉ số sức khỏe', vitals.slice().reverse().map(vitalLine)),
    section('Ghi chú chăm sóc', notes.map((n) => `${n.createdAt} [${CATEGORY_VI[n.category] || n.category}] ${deidentify(n.note, r.fullName)}`)),
    section('Lịch sắp tới', upcoming.slice(0, 8).map((s) => `${String(s.startAt).slice(0, 16)} ${deidentify(s.title, r.fullName)}`)),
  ].join('\n\n');
}

async function weeklyFacts(r, weekStart) {
  const { notes, vitals, events } = await aiModel.weekFacts(r.id, weekStart);
  return [
    `Tuần bắt đầu ngày ${weekStart}. Người cao tuổi: ${r.age} tuổi, ${r.gender === 'female' ? 'nữ' : 'nam'}.`,
    section('Ghi chú gia đình được xem', notes.map((n) => `${n.day} [${CATEGORY_VI[n.category] || n.category}] ${deidentify(n.note, r.fullName)}`)),
    section('Chỉ số sức khỏe', vitals.map(vitalLine)),
    section('Hoạt động và lịch', events.map((e) => `${e.startAt} ${deidentify(e.title, r.fullName)}`)),
  ].join('\n\n');
}

/** Built only from familyView(): a relative's summary can never contain more than their page shows. */
function familyFacts(view) {
  const name = view.resident.fullName;
  const lines = [
    `Người cao tuổi: ${view.resident.age} tuổi. Tình trạng: ${view.resident.status === 'hospital' ? 'đang nằm viện' : 'đang ở trung tâm'}.`,
    section('Lịch sắp tới', (view.schedules || []).slice(0, 8).map((s) => `${String(s.startAt).slice(0, 16)} ${deidentify(s.title, name)}`)),
    section('Tóm tắt tuần nhân viên đã gửi', (view.summaries || []).slice(0, 2).map((s) => `Tuần từ ${s.weekStart}: ${deidentify(s.content, name)}`)),
  ];
  if (view.accessLevel === 'full') {
    lines.push(
      section('Ghi chú nhân viên chia sẻ (14 ngày)', (view.careNotes || []).slice(0, 15).map((n) => `${String(n.createdAt).slice(0, 10)} ${deidentify(n.note, name)}`)),
      section('Chỉ số sức khỏe (14 ngày)', (view.vitals || []).slice(0, 10).reverse().map(vitalLine)),
      section('Thuốc đang dùng', (view.medications || []).map((m) => `${m.name} ${m.dosage || ''}`)),
    );
  }
  if (view.photoUpdates?.length) lines.push(`Có ${view.photoUpdates.length} ảnh sinh hoạt gần đây.`);
  return lines.join('\n\n');
}

// ---------- Generate, with the cache ----------

async function summarize({ residentId, audience, kind, facts, actor, ip, maxTokens }) {
  const inputHash = hash(`${modelName()}\n${kind}\n${facts}`);
  const cached = await aiModel.findCached(residentId, audience, inputHash);
  let result;
  if (cached) {
    result = { content: cached.content, generatedAt: cached.createdAt, cached: true };
  } else {
    const content = await generate({ system: PROMPTS[kind].system, prompt: `Dữ liệu:\n\n${facts}`, maxTokens });
    await aiModel.save({ residentId, audience, inputHash, content, model: modelName(), createdBy: actor.id });
    result = { content, generatedAt: null, cached: false };
  }
  // Ids only: the summary text itself may hold health details.
  await audit.record({ actorId: actor.id, action: 'ai.summary', entityType: 'resident', entityId: Number(residentId), after: { audience, cached: result.cached }, ip });
  return { ...result, model: modelName() };
}

function assertEnabled() {
  if (!aiEnabled()) throw new ApiError(503, 'AI_DISABLED', 'AI summaries are turned off on this server.');
}

export const status = () => ({ enabled: aiEnabled(), model: aiEnabled() ? modelName() : null });

export async function forStaff(residentId, { days }, actor, ip) {
  assertEnabled();
  const r = await residentModel.findById(residentId);
  if (!r) throw ApiError.notFound('Resident not found.');
  return summarize({ residentId, audience: 'staff', kind: 'staff', facts: await staffFacts(r, days), actor, ip });
}

export async function weeklyDraft(residentId, { weekStart }, actor, ip) {
  assertEnabled();
  const r = await residentModel.findById(residentId);
  if (!r) throw ApiError.notFound('Resident not found.');
  return summarize({ residentId, audience: 'weekly_draft', kind: 'weekly_draft', facts: await weeklyFacts(r, weekStart), actor, ip });
}

export async function forRelative(residentId, user, ip) {
  assertEnabled();
  const link = await findLink(residentId, user);
  const view = await familyView(residentId, link);
  return summarize({ residentId, audience: link.accessLevel === 'full' ? 'family_full' : 'family_basic', kind: 'family', facts: familyFacts(view), actor: user, ip });
}
