import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';

const accounts = {
  1: { id: 1, role: 'admin', is_owner: 1 },
  2: { id: 2, role: 'admin', is_owner: 0 },
  3: { id: 3, role: 'nurse', is_owner: 0 },
  4: { id: 4, role: 'relative', is_owner: 0 },
  5: { id: 5, role: 'relative', is_owner: 0 },
};
const files = {};
const userModel = {
  findById: mock.fn(async (id) => (accounts[id] ? { ...accounts[id], photo_url: files[id] ? `/api/files/users/${id}/photo` : null } : null)),
  getPhotoFile: mock.fn(async (id) => files[id] ?? null),
  setPhotoFile: mock.fn(async (id, name) => { files[id] = name; }),
};
const image = {
  saveImage: mock.fn(async () => 'profile-abcdef12.jpg'),
  deleteImage: mock.fn(async () => {}),
  filePath: (name) => `/uploads/${name}`,
};
const audit = { record: mock.fn() };

mock.module('../src/models/user.model.js', { exports: userModel });
mock.module('../src/services/image.service.js', { exports: image });
mock.module('../src/services/audit.service.js', { exports: audit });

const service = await import('../src/services/userPhoto.service.js');
const file = { buffer: Buffer.from('x') };

async function rejectsWith(promise, code) {
  await assert.rejects(promise, (err) => { assert.equal(err.code, code); return true; });
}

beforeEach(() => {
  for (const k of Object.keys(files)) delete files[k];
  for (const fn of [...Object.values(userModel), image.saveImage, image.deleteImage, audit.record]) fn.mock.resetCalls();
});

describe('setting a profile photo', () => {
  it('lets anyone set their own photo, and logs it', async () => {
    const user = await service.setPhoto(4, file, accounts[4], '::1');
    assert.equal(user.photo_url, '/api/files/users/4/photo');
    assert.equal(audit.record.mock.calls[0].arguments[0].action, 'user.photo_add');
  });

  it('lets an Admin set a staff member\'s photo, and replaces the old file', async () => {
    files[3] = 'profile-old00000.jpg';
    await service.setPhoto(3, file, accounts[2]);
    assert.equal(image.deleteImage.mock.calls[0].arguments[0], 'profile-old00000.jpg');
    assert.equal(audit.record.mock.calls[0].arguments[0].action, 'user.photo_replace');
  });

  it('refuses a nurse changing someone else\'s photo', async () => {
    await rejectsWith(service.setPhoto(4, file, accounts[3]), 'FORBIDDEN');
    assert.equal(image.saveImage.mock.callCount(), 0);
  });

  it('refuses another Admin changing the Owner\'s photo', async () => {
    await rejectsWith(service.setPhoto(1, file, accounts[2]), 'FORBIDDEN');
  });

  it('says so when there is no photo to remove', async () => {
    await rejectsWith(service.removePhoto(3, accounts[3]), 'NOT_FOUND');
  });
});

describe('who can see a profile photo', () => {
  beforeEach(() => { files[3] = 'profile-nurse000.jpg'; files[4] = 'profile-relativ0.jpg'; });

  it('shows staff photos to relatives', async () => {
    assert.equal(await service.photoPath(3, accounts[5]), '/uploads/profile-nurse000.jpg');
  });

  it('shows a relative\'s photo to staff and to that relative only', async () => {
    assert.equal(await service.photoPath(4, accounts[3]), '/uploads/profile-relativ0.jpg');
    assert.equal(await service.photoPath(4, accounts[4]), '/uploads/profile-relativ0.jpg');
    await rejectsWith(service.photoPath(4, accounts[5]), 'NOT_FOUND');
  });

  it('answers 404 for an account without a photo', async () => {
    await rejectsWith(service.photoPath(2, accounts[3]), 'NOT_FOUND');
  });
});
