import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.GEMINI_API_KEY = 'test-key';
process.env.GEMINI_MODEL = 'gemini-test';

const resident = { id: 1, fullName: 'Nguyễn Văn An', age: 86, gender: 'male', status: 'active', mobilityLevel: 'walking_aid', fallRisk: 'high' };
const aiModel = {
  findCached: mock.fn(async () => null), save: mock.fn(), dosesSince: mock.fn(async () => []),
  notesSince: mock.fn(async () => [{ createdAt: '2026-12-09 08:00', category: 'incident', note: 'Cụ An trượt chân, con gái Lan (0912 000 004) đã được báo.' }]),
  medicationChangesSince: mock.fn(async () => []), weekFacts: mock.fn(async () => ({ notes: [], vitals: [], events: [] })),
};
const audit = { record: mock.fn() };
const fullView = {
  accessLevel: 'full', resident: { fullName: 'Nguyễn Văn An', age: 86, status: 'active' }, schedules: [], summaries: [],
  careNotes: [{ createdAt: '2026-12-09', note: 'Cụ An tham gia lớp làm hoa giấy.' }], vitals: [{ measuredAt: '2026-12-09 07:00', spo2: 92 }], medications: [{ name: 'Amlodipine', dosage: '5mg' }],
};
const family = { findLink: mock.fn(async () => ({ accessLevel: 'full' })), familyView: mock.fn(async () => fullView) };

mock.module('../src/models/aiSummary.model.js', { exports: aiModel });
mock.module('../src/models/resident.model.js', { exports: { findById: async () => resident } });
mock.module('../src/models/health.model.js', { exports: { listAllergies: async () => [], listConditions: async () => [] } });
mock.module('../src/models/care.model.js', { exports: {
  listMedications: async () => [], listSchedules: async () => [],
  listVitals: async () => [{ measuredAt: '2026-12-09 07:00:00', bpSystolic: 150, bpDiastolic: 95 }],
} });
mock.module('../src/services/audit.service.js', { exports: audit });
mock.module('../src/services/family.service.js', { exports: family });

const { env } = await import('../src/config/env.js');
const ai = await import('../src/services/aiSummary.service.js');
const actor = { id: 2 };

let sent;
function geminiReplies(status, body) {
  globalThis.fetch = mock.fn(async (url, init) => {
    sent = { url, init, body: JSON.parse(init.body) };
    return { ok: status < 400, status, json: async () => body };
  });
}
const reply = (text) => ({ candidates: [{ content: { parts: [{ text }] } }] });

describe('AI summaries', () => {
  beforeEach(() => {
    for (const fn of [...Object.values(aiModel), audit.record]) fn.mock.resetCalls();
    aiModel.findCached.mock.mockImplementation(async () => null);
    env.ai.geminiKey = 'test-key';
    geminiReplies(200, reply('Tình hình chung: ổn định.'));
  });

  it('removes the resident\'s name and phone numbers before sending', () => {
    assert.equal(ai.deidentify('Cụ An đi dạo; gọi 0912 000 004', 'Nguyễn Văn An'), 'cụ đi dạo; gọi [số điện thoại]');
    assert.equal(ai.deidentify('Ông Nguyễn Văn An ăn tốt', 'Nguyễn Văn An'), 'cụ ăn tốt');
  });

  it('staff summary: sends the record without names, flags vitals out of range, caches and audits', async () => {
    const out = await ai.forStaff(1, { days: 7 }, actor);
    assert.equal(out.content, 'Tình hình chung: ổn định.');
    assert.match(sent.url, /models\/gemini-test:generateContent$/);
    assert.equal(sent.init.headers['x-goog-api-key'], 'test-key');
    const prompt = sent.body.contents[0].parts[0].text;
    assert.doesNotMatch(prompt, /Nguyễn|An\b|0912/);
    assert.match(prompt, /ngoài ngưỡng: huyết áp/);
    assert.equal(aiModel.save.mock.calls[0].arguments[0].audience, 'staff');
    assert.deepEqual(audit.record.mock.calls[0].arguments[0].after, { audience: 'staff', cached: false });
  });

  it('reuses a cached summary for the same facts instead of calling Gemini', async () => {
    aiModel.findCached.mock.mockImplementation(async () => ({ content: 'Đã lưu.', createdAt: '2026-12-10 08:00:00' }));
    const out = await ai.forStaff(1, { days: 7 }, actor);
    assert.equal(out.cached, true);
    assert.equal(globalThis.fetch.mock.callCount(), 0);
  });

  it('relative summary is built from what their page shows, with their access level', async () => {
    await ai.forRelative(1, { id: 4 });
    const prompt = sent.body.contents[0].parts[0].text;
    assert.match(prompt, /lớp làm hoa giấy/);
    assert.doesNotMatch(prompt, /Nguyễn Văn An/);
    assert.equal(aiModel.save.mock.calls[0].arguments[0].audience, 'family_full');
  });

  it('a relative with basic access gets no vitals, notes or medicines in the prompt', async () => {
    family.findLink.mock.mockImplementationOnce(async () => ({ accessLevel: 'basic' }));
    family.familyView.mock.mockImplementationOnce(async () => ({ accessLevel: 'basic', resident: fullView.resident, schedules: [], summaries: [] }));
    await ai.forRelative(1, { id: 6 });
    const prompt = sent.body.contents[0].parts[0].text;
    assert.doesNotMatch(prompt, /Amlodipine|SpO2|hoa giấy/);
    assert.equal(aiModel.save.mock.calls[0].arguments[0].audience, 'family_basic');
  });

  it('is off without an API key', async () => {
    env.ai.geminiKey = '';
    assert.deepEqual(ai.status(), { enabled: false, model: null });
    await assert.rejects(ai.forStaff(1, { days: 7 }, actor), (err) => err.status === 503 && err.code === 'AI_DISABLED');
  });

  it('turns Gemini\'s quota error into a friendly 429', async () => {
    geminiReplies(429, { error: { message: 'Resource exhausted' } });
    await assert.rejects(ai.forStaff(1, { days: 7 }, actor), (err) => err.status === 429 && err.code === 'AI_BUSY');
    assert.equal(aiModel.save.mock.callCount(), 0);
  });
});
