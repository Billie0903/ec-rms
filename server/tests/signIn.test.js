import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';

const conn = { query: mock.fn(async () => [[]]) };
const userModel = { findByLoginWithHash: mock.fn(), findById: mock.fn(), updatePasswordHash: mock.fn() };
const inviteModel = { findValidByTokenHash: mock.fn(), markUsed: mock.fn(), invalidateForUser: mock.fn(), create: mock.fn() };
const mail = { sendResetEmail: mock.fn(async () => ({ sent: true })), sendActivationEmail: mock.fn(async () => ({ sent: true })) };
const audit = { record: mock.fn() };

mock.module('../src/models/user.model.js', { exports: userModel });
mock.module('../src/models/invite.model.js', { exports: inviteModel });
mock.module('../src/services/mail.service.js', { exports: mail });
mock.module('../src/services/audit.service.js', { exports: audit });
mock.module('../src/config/db.js', { exports: { pool: {}, withTransaction: async (work) => work(conn) } });

const { normalizePhone, parseIdentifier } = await import('../src/utils/contact.js');
const { createUserSchema } = await import('../src/validators/user.validator.js');
const auth = await import('../src/services/auth.service.js');
const users = await import('../src/services/user.service.js');

const lan = { id: 4, full_name: 'Lan', email: 'lan@x.vn', phone: '0912000004', role: 'relative', status: 'active' };
const hung = { ...lan, id: 11, email: null, phone: '0987000011' };

function reset() {
  for (const fn of [...Object.values(userModel), ...Object.values(inviteModel), mail.sendResetEmail, audit.record]) fn.mock.resetCalls();
  inviteModel.findValidByTokenHash.mock.mockImplementation(async () => ({ id: 1, user_id: 4, used_at: null, expired: 0, user_status: 'active', full_name: 'Lan' }));
  userModel.findById.mock.mockImplementation(async () => lan);
}

async function rejectsWith(promise, status) {
  await assert.rejects(promise, (err) => { assert.equal(err.status, status); return true; });
}

describe('phone numbers and sign-in names', () => {
  it('stores every way of writing a number the same', () => {
    for (const v of ['0912345678', '0912 345 678', '0912.345.678', '+84912345678', '+84 912 345 678']) assert.equal(normalizePhone(v), '0912345678');
    assert.equal(normalizePhone('0212345678'), null);
    assert.equal(normalizePhone('12345'), null);
  });

  it('tells an email from a phone number', () => {
    assert.deepEqual(parseIdentifier(' Lan@X.vn '), { email: 'lan@x.vn' });
    assert.deepEqual(parseIdentifier('0912 000 004'), { phone: '0912000004' });
    assert.equal(parseIdentifier('lan'), null);
  });

  it('needs a phone for relatives, and an email or phone for staff', () => {
    assert.equal(createUserSchema.safeParse({ fullName: 'Lan', email: 'lan@x.vn', role: 'relative' }).success, false);
    assert.equal(createUserSchema.safeParse({ fullName: 'Lan', phone: '0912000004', role: 'relative' }).success, true);
    assert.equal(createUserSchema.safeParse({ fullName: 'Hà', role: 'nurse' }).success, false);
    assert.equal(createUserSchema.safeParse({ fullName: 'Hà', phone: '0912000004', role: 'nurse' }).success, true);
  });
});

describe('forgot password', () => {
  beforeEach(reset);

  it('emails a reset link when the account has an email', async () => {
    userModel.findByLoginWithHash.mock.mockImplementation(async () => lan);
    await auth.forgotPassword({ identifier: { email: 'lan@x.vn' } });
    assert.equal(inviteModel.create.mock.calls[0].arguments[0].purpose, 'reset');
    await new Promise((r) => setImmediate(r));
    assert.equal(mail.sendResetEmail.mock.calls[0].arguments[0].to, 'lan@x.vn');
  });

  it('answers the same, and sends nothing, for unknown accounts and accounts without email', async () => {
    userModel.findByLoginWithHash.mock.mockImplementation(async () => null);
    const unknown = await auth.forgotPassword({ identifier: { phone: '0999999999' } });
    userModel.findByLoginWithHash.mock.mockImplementation(async () => hung);
    const noEmail = await auth.forgotPassword({ identifier: { phone: '0987000011' } });
    assert.deepEqual(unknown, noEmail);
    assert.equal(inviteModel.create.mock.callCount(), 0);
  });
});

describe('reset link', () => {
  beforeEach(reset);

  it('sets the new password once and signs in', async () => {
    const { token } = await auth.resetPassword({ token: 'x'.repeat(43), password: 'NewPass123' });
    assert.ok(token);
    assert.equal(userModel.updatePasswordHash.mock.calls[0].arguments[0], 4);
    assert.equal(inviteModel.markUsed.mock.calls[0].arguments[0], 1);
    assert.equal(audit.record.mock.calls[0].arguments[0].action, 'auth.reset_password');
  });

  it('refuses used, expired, unknown and activation links', async () => {
    inviteModel.findValidByTokenHash.mock.mockImplementation(async () => ({ id: 1, user_id: 4, used_at: '2026-12-10', expired: 0, user_status: 'active' }));
    await rejectsWith(auth.resetPassword({ token: 't', password: 'NewPass123' }), 410);
    inviteModel.findValidByTokenHash.mock.mockImplementation(async () => ({ id: 1, user_id: 4, used_at: null, expired: 1, user_status: 'active' }));
    await rejectsWith(auth.resetPassword({ token: 't', password: 'NewPass123' }), 410);
    inviteModel.findValidByTokenHash.mock.mockImplementation(async () => null);
    await rejectsWith(auth.resetPassword({ token: 't', password: 'NewPass123' }), 404);
    assert.equal(inviteModel.findValidByTokenHash.mock.calls[0].arguments[2], 'reset');
    assert.equal(userModel.updatePasswordHash.mock.callCount(), 0);
  });
});

describe('reset link from the center (for Zalo)', () => {
  beforeEach(reset);
  const admin = { id: 1 };

  it('gives a link for an active relative, even with no email', async () => {
    userModel.findById.mock.mockImplementation(async () => hung);
    const { resetLink } = await users.issueResetLink(11, admin, null, { onlyRelatives: true });
    assert.match(resetLink, /\/reset-password\//);
  });

  it('keeps Office to relatives, and the Owner to the Owner', async () => {
    userModel.findById.mock.mockImplementation(async () => ({ ...lan, role: 'nurse' }));
    await rejectsWith(users.issueResetLink(3, admin, null, { onlyRelatives: true }), 403);
    userModel.findById.mock.mockImplementation(async () => ({ ...lan, id: 1, role: 'admin', is_owner: 1 }));
    await rejectsWith(users.issueResetLink(1, { id: 10 }, null), 403);
  });

  it('refuses accounts that are not active', async () => {
    userModel.findById.mock.mockImplementation(async () => ({ ...lan, status: 'invited' }));
    await rejectsWith(users.issueResetLink(4, admin, null), 409);
    userModel.findById.mock.mockImplementation(async () => ({ ...lan, status: 'disabled' }));
    await rejectsWith(users.issueResetLink(4, admin, null), 409);
  });
});
