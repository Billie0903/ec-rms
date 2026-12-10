import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.CENTER_PHONE = '0965 319 566';

const conn = { query: async () => [[{ fullName: 'Trần Văn Cường' }]] };
const model = {
  recipientsFor: mock.fn(), create: mock.fn(), sentRecently: mock.fn(), markEmailed: mock.fn(),
  listForUser: mock.fn(), unreadCount: mock.fn(), markRead: mock.fn(), markAllRead: mock.fn(), listForResident: mock.fn(),
};
const calls = { contactsFor: mock.fn(), listForResident: mock.fn(), create: mock.fn(), findById: mock.fn() };
const mail = { sendNotificationEmail: mock.fn(async () => ({ sent: true })) };
const audit = { record: mock.fn() };
const health = { assertEditableResident: mock.fn(async () => ({})), assertResident: mock.fn(async () => ({})) };

mock.module('../src/models/notification.model.js', { exports: model });
mock.module('../src/models/call.model.js', { exports: calls });
mock.module('../src/services/mail.service.js', { exports: mail });
mock.module('../src/services/audit.service.js', { exports: audit });
mock.module('../src/services/health.service.js', { exports: health });
mock.module('../src/config/db.js', { exports: { pool: conn, withTransaction: async (work) => work(conn) } });

const notifications = await import('../src/services/notification.service.js');
const callService = await import('../src/services/call.service.js');
const { logCallSchema, sendNotificationSchema } = await import('../src/validators/family.validator.js');
const actor = { id: 2 };
const minh = { id: 5, fullName: 'Trần Đức Minh', email: 'minh@example.com', status: 'active' };
const hung = { id: 11, fullName: 'Đặng Văn Hùng', email: null, status: 'active' };
const tick = () => new Promise((r) => setImmediate(r));

function reset() {
  for (const fn of [...Object.values(model), ...Object.values(calls), mail.sendNotificationEmail, audit.record]) fn.mock.resetCalls();
  model.recipientsFor.mock.mockImplementation(async () => [minh, hung]);
  model.create.mock.mockImplementation(async () => 41);
  model.sentRecently.mock.mockImplementation(async () => false);
  calls.contactsFor.mock.mockImplementation(async () => [{ userId: 5, fullName: 'Trần Đức Minh', phone: '0912000005' }, { userId: 6, fullName: 'Không số', phone: null }]);
  calls.create.mock.mockImplementation(async () => 7);
  calls.findById.mock.mockImplementation(async (id) => ({ id }));
}

describe('automatic family notifications', () => {
  beforeEach(reset);

  it('hospital: "please call the center" to full-access or emergency contacts, emailed with no details', async () => {
    const result = await notifications.residentWentToHospital(3);
    assert.equal(model.recipientsFor.mock.calls[0].arguments[1], 'urgent');
    const [n, ids] = model.create.mock.calls[0].arguments;
    assert.equal(n.kind, 'urgent');
    assert.equal(n.title, 'Có thông tin quan trọng về cụ Trần Văn Cường');
    assert.match(n.body, /0965 319 566/);
    assert.deepEqual(ids, [5, 11]);
    assert.deepEqual(result, { id: 41, recipients: 2, emailed: 1 });
    await tick();
    // Only Minh has an email; the email itself gets no title or body.
    assert.equal(mail.sendNotificationEmail.mock.callCount(), 1);
    assert.deepEqual(mail.sendNotificationEmail.mock.calls[0].arguments[0], { to: 'minh@example.com', fullName: 'Trần Đức Minh', urgent: true });
    assert.deepEqual(model.markEmailed.mock.calls[0].arguments, [41, 5]);
  });

  it('weekly summary: every linked relative, bell only', async () => {
    await notifications.summaryPublished(3);
    assert.equal(model.recipientsFor.mock.calls[0].arguments[1], 'all');
    await tick();
    assert.equal(mail.sendNotificationEmail.mock.callCount(), 0);
  });

  it('photos: only relatives with photo consent, and one bell per few hours', async () => {
    await notifications.photosPosted(1);
    assert.equal(model.recipientsFor.mock.calls[0].arguments[1], 'photos');
    model.sentRecently.mock.mockImplementation(async () => true);
    assert.equal(await notifications.photosPosted(1), null);
    assert.equal(model.create.mock.callCount(), 1);
  });

  it('never breaks the action that triggered it', async () => {
    model.recipientsFor.mock.mockImplementation(async () => { throw new Error('db down'); });
    const errors = mock.method(console, 'error', () => {});
    assert.equal(await notifications.summaryPublished(3), null);
    errors.mock.restore();
  });
});

describe('staff messages to a family', () => {
  beforeEach(reset);

  it('sends to the audience staff chose and audits ids only', async () => {
    const body = sendNotificationSchema.parse({ title: 'Lịch thăm dịp Tết', body: 'Từ 8:00 đến 17:00.', audience: 'full' });
    await notifications.send(1, body, actor, '::1');
    assert.equal(model.recipientsFor.mock.calls[0].arguments[1], 'full');
    assert.equal(model.create.mock.calls[0].arguments[0].createdBy, 2);
    assert.deepEqual(audit.record.mock.calls[0].arguments[0].after, { notificationId: 41, kind: 'update', recipients: 2 });
  });

  it('an urgent message goes to emergency contacts whatever audience was picked', async () => {
    await notifications.send(1, sendNotificationSchema.parse({ kind: 'urgent', title: 'Vui lòng gọi trung tâm', audience: 'full' }), actor);
    assert.equal(model.recipientsFor.mock.calls[0].arguments[1], 'urgent');
  });

  it('rejects a title that is too short', () => {
    assert.equal(sendNotificationSchema.safeParse({ title: 'Hi' }).success, false);
  });
});

describe('own notifications', () => {
  beforeEach(reset);

  it('marking someone else\'s notification read is a 404', async () => {
    model.markRead.mock.mockImplementation(async () => false);
    await assert.rejects(notifications.markRead(41, { id: 4 }), (err) => err.status === 404);
  });
});

describe('call log', () => {
  beforeEach(reset);

  it('takes the name and number from the linked relative', async () => {
    await callService.log(3, logCallSchema.parse({ relativeUserId: 5, reason: 'hospital', outcome: 'no_answer' }), actor);
    const row = calls.create.mock.calls[0].arguments[0];
    assert.equal(row.contactName, 'Trần Đức Minh');
    assert.equal(row.phone, '0912000005');
    assert.deepEqual(audit.record.mock.calls[0].arguments[0].after, { callId: 7, reason: 'hospital', outcome: 'no_answer' });
  });

  it('refuses someone who is not linked to the resident', async () => {
    await assert.rejects(callService.log(3, { relativeUserId: 99, reason: 'routine', outcome: 'reached' }, actor), (err) => err.status === 400);
  });

  it('asks for the number when the relative has none on file', async () => {
    await assert.rejects(callService.log(3, { relativeUserId: 6, reason: 'routine', outcome: 'reached' }, actor), (err) => err.status === 400);
  });

  it('accepts another number, such as the backup phone on the contract', () => {
    const d = logCallSchema.parse({ contactName: 'Chị Hạnh', phone: '+1 415 555 0101', reason: 'fall', outcome: 'reached' });
    assert.equal(d.phone, '+14155550101');
    assert.equal(logCallSchema.safeParse({ reason: 'fall', outcome: 'reached' }).success, false);
  });
});
