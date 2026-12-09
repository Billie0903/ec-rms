import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as server from '../src/config/permissions.js';
import * as client from '../../client/src/utils/permissions.js';

describe('permissions', () => {
  it('client and server use the same permission table', () => {
    assert.deepEqual(client.PERMISSIONS, server.PERMISSIONS);
    assert.deepEqual(client.ROLES, server.ROLES);
  });

  it('only the Pharmacist, Head nurse and Admin edit medicines and allergies', () => {
    for (const role of server.ROLES) {
      const expected = ['admin', 'head_nurse', 'pharmacist'].includes(role);
      assert.equal(server.can(role, 'medications.write'), expected, role);
      assert.equal(server.can(role, 'allergies.write'), expected, role);
    }
  });

  it('Office sees allergies but no other medical records', () => {
    assert.equal(server.can('office', 'allergies.read'), true);
    for (const p of ['conditions.read', 'medications.read', 'care.read', 'photos.read', 'summaries.read']) {
      assert.equal(server.can('office', p), false, p);
    }
  });

  it('only Admins approve archives, and Admins never request one', () => {
    assert.deepEqual(server.PERMISSIONS['residents.archive'], ['admin']);
    assert.equal(server.can('admin', 'archive.request'), false);
  });

  it('relatives reach only the family portal', () => {
    const allowed = Object.keys(server.PERMISSIONS).filter((p) => server.can('relative', p));
    assert.deepEqual(allowed, ['family.read']);
  });

  it('rejects a misspelled permission', () => {
    assert.throws(() => server.can('admin', 'medication.write'), /Unknown permission/);
  });
});
