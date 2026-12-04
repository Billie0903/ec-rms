import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';

const dummyConn = { query: mock.fn() };
const mockFindByIdWithHash = mock.fn();
const mockUpdatePasswordHash = mock.fn();
const mockAuditRecord = mock.fn();
const mockWithTransaction = mock.fn(async (work) => work(dummyConn));

mock.module('../src/models/user.model.js', {
  exports: {
    findByIdWithHash: mockFindByIdWithHash,
    updatePasswordHash: mockUpdatePasswordHash,
  },
});

mock.module('../src/services/audit.service.js', {
  exports: {
    record: mockAuditRecord,
  },
});

mock.module('../src/config/db.js', {
  exports: {
    pool: {},
    withTransaction: mockWithTransaction,
  },
});

const { changePasswordSchema } = await import('../src/validators/auth.validator.js');
const { ApiError } = await import('../src/utils/ApiError.js');
const { changePassword: changePasswordService } = await import('../src/services/auth.service.js');

const mockServiceChangePassword = mock.fn();
mock.module('../src/services/auth.service.js', {
  exports: {
    changePassword: mockServiceChangePassword,
  },
});

const { changePassword: changePasswordController } = await import('../src/controllers/auth.controller.js');

describe('changePasswordSchema', () => {
  it('accepts a valid change-password payload', () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: 'OldPassword1',
      newPassword: 'NewPassword2',
      confirmPassword: 'NewPassword2',
    });

    assert.equal(result.success, true);
    assert.deepEqual(result.data, {
      currentPassword: 'OldPassword1',
      newPassword: 'NewPassword2',
      confirmPassword: 'NewPassword2',
    });
  });

  it('rejects missing or empty currentPassword', () => {
    const missing = changePasswordSchema.safeParse({
      newPassword: 'NewPassword2',
      confirmPassword: 'NewPassword2',
    });
    assert.equal(missing.success, false);
    assert.ok(missing.error.issues.some((issue) => issue.path[0] === 'currentPassword'));

    const empty = changePasswordSchema.safeParse({
      currentPassword: '',
      newPassword: 'NewPassword2',
      confirmPassword: 'NewPassword2',
    });
    assert.equal(empty.success, false);
    assert.ok(empty.error.issues.some((issue) => issue.path[0] === 'currentPassword'));
  });

  it('rejects weak newPassword (too short, missing letter, missing number)', () => {
    const weakCases = ['Abc1234', '12345678', 'Abcdefgh'];

    for (const newPassword of weakCases) {
      const result = changePasswordSchema.safeParse({
        currentPassword: 'OldPassword1',
        newPassword,
        confirmPassword: newPassword,
      });

      assert.equal(result.success, false, `Expected "${newPassword}" to fail validation`);
      assert.ok(result.error.issues.some((issue) => issue.path[0] === 'newPassword'));
    }
  });

  it('rejects mismatched confirmPassword', () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: 'OldPassword1',
      newPassword: 'NewPassword2',
      confirmPassword: 'DifferentPassword2',
    });

    assert.equal(result.success, false);
    assert.ok(result.error.issues.some((issue) => issue.path[0] === 'confirmPassword'));
  });

  it('rejects newPassword equal to currentPassword', () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: 'SamePassword1',
      newPassword: 'SamePassword1',
      confirmPassword: 'SamePassword1',
    });

    assert.equal(result.success, false);
    assert.ok(result.error.issues.some((issue) => issue.path[0] === 'newPassword'));
  });
});

describe('authService.changePassword', () => {
  beforeEach(() => {
    mockFindByIdWithHash.mock.resetCalls();
    mockUpdatePasswordHash.mock.resetCalls();
    mockAuditRecord.mock.resetCalls();
    mockWithTransaction.mock.resetCalls();
  });

  it('verifies currentPassword, hashes newPassword, updates hash, and records audit log', async () => {
    const currentHash = await bcrypt.hash('OldPassword1', 4);
    const user = { id: 42, status: 'active', password_hash: currentHash };

    mockFindByIdWithHash.mock.mockImplementationOnce(async () => user);
    mockUpdatePasswordHash.mock.mockImplementationOnce(async () => {});
    mockAuditRecord.mock.mockImplementationOnce(async () => {});

    await changePasswordService(
      user.id,
      { currentPassword: 'OldPassword1', newPassword: 'NewPassword2' },
      '127.0.0.1',
    );

    assert.equal(mockFindByIdWithHash.mock.callCount(), 1);
    assert.deepEqual(mockFindByIdWithHash.mock.calls[0].arguments, [42]);
    assert.equal(mockWithTransaction.mock.callCount(), 1);

    assert.equal(mockUpdatePasswordHash.mock.callCount(), 1);
    const [updatedId, newHash, updateConn] = mockUpdatePasswordHash.mock.calls[0].arguments;
    assert.equal(updatedId, user.id);
    assert.notEqual(newHash, 'NewPassword2');
    assert.equal(await bcrypt.compare('NewPassword2', newHash), true);
    assert.equal(updateConn, dummyConn);

    assert.equal(mockAuditRecord.mock.callCount(), 1);
    assert.deepEqual(mockAuditRecord.mock.calls[0].arguments, [
      {
        actorId: user.id,
        action: 'auth.change_password',
        entityType: 'user',
        entityId: user.id,
        ip: '127.0.0.1',
      },
      dummyConn,
    ]);
  });

  it('rejects wrong currentPassword with 400 VALIDATION_ERROR and does not update or audit', async () => {
    const currentHash = await bcrypt.hash('OldPassword1', 4);
    const user = { id: 42, status: 'active', password_hash: currentHash };

    mockFindByIdWithHash.mock.mockImplementationOnce(async () => user);

    await assert.rejects(
      () =>
        changePasswordService(
          user.id,
          { currentPassword: 'WrongPassword1', newPassword: 'NewPassword2' },
          '127.0.0.1',
        ),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 400);
        assert.equal(err.code, 'VALIDATION_ERROR');
        assert.ok(Array.isArray(err.details));
        assert.ok(err.details.some((d) => d.field === 'currentPassword'));
        return true;
      },
    );

    assert.equal(mockUpdatePasswordHash.mock.callCount(), 0);
    assert.equal(mockAuditRecord.mock.callCount(), 0);
  });

  it('rejects missing user with 401 UNAUTHORIZED', async () => {
    mockFindByIdWithHash.mock.mockImplementationOnce(async () => null);

    await assert.rejects(
      () =>
        changePasswordService(
          999,
          { currentPassword: 'OldPassword1', newPassword: 'NewPassword2' },
          '127.0.0.1',
        ),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 401);
        assert.equal(err.code, 'UNAUTHORIZED');
        return true;
      },
    );

    assert.equal(mockUpdatePasswordHash.mock.callCount(), 0);
    assert.equal(mockAuditRecord.mock.callCount(), 0);
  });

  it('rejects non-active user with 401 UNAUTHORIZED', async () => {
    const currentHash = await bcrypt.hash('OldPassword1', 4);
    mockFindByIdWithHash.mock.mockImplementationOnce(async () => ({
      id: 42,
      status: 'disabled',
      password_hash: currentHash,
    }));

    await assert.rejects(
      () =>
        changePasswordService(
          42,
          { currentPassword: 'OldPassword1', newPassword: 'NewPassword2' },
          '127.0.0.1',
        ),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 401);
        assert.equal(err.code, 'UNAUTHORIZED');
        return true;
      },
    );

    assert.equal(mockUpdatePasswordHash.mock.callCount(), 0);
    assert.equal(mockAuditRecord.mock.callCount(), 0);
  });
});

describe('authController.changePassword', () => {
  beforeEach(() => {
    mockServiceChangePassword.mock.resetCalls();
  });

  it('calls authService.changePassword and responds with 204', async () => {
    mockServiceChangePassword.mock.mockImplementationOnce(async () => {});

    const req = {
      user: { id: 42 },
      valid: {
        body: {
          currentPassword: 'OldPassword1',
          newPassword: 'NewPassword2',
          confirmPassword: 'NewPassword2',
        },
      },
      ip: '10.0.0.5',
    };

    const endMock = mock.fn(() => res);
    const statusMock = mock.fn(() => res);
    const res = {
      status: statusMock,
      end: endMock,
    };

    await changePasswordController(req, res);

    assert.equal(mockServiceChangePassword.mock.callCount(), 1);
    assert.deepEqual(mockServiceChangePassword.mock.calls[0].arguments, [
      42,
      req.valid.body,
      '10.0.0.5',
    ]);
    assert.equal(statusMock.mock.callCount(), 1);
    assert.deepEqual(statusMock.mock.calls[0].arguments, [204]);
    assert.equal(endMock.mock.callCount(), 1);
  });
});
