/**
 * Mirror of server/src/config/permissions.js, used only to show or hide buttons and tabs.
 * The server checks every request itself; keep both files in sync.
 *
 * Roles:
 *   admin       full control; the first Admin is the locked Owner (users.is_owner)
 *   office      admissions, profiles, relatives; no medical records
 *   head_nurse  runs daily care, assigns nurses, edits medicines and allergies
 *   pharmacist  edits medicines and allergies, records care like a nurse
 *   nurse       records vitals, notes, schedule, photos and doses
 *   relative    family portal only
 */
export const ROLES = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse', 'relative'];
export const STAFF_ROLES = ['admin', 'office', 'head_nurse', 'pharmacist', 'nurse'];
export const CLINICAL_ROLES = ['admin', 'head_nurse', 'pharmacist', 'nurse'];
/** Who can be a resident's primary nurse; they see "Của tôi" first on the resident list. */
export const NURSE_ROLES = ['head_nurse', 'nurse'];
const MEDICINE_EDITORS = ['admin', 'head_nurse', 'pharmacist'];

export const PERMISSIONS = {
  'residents.read': STAFF_ROLES,
  'residents.write': ['admin', 'office', 'head_nurse'],
  'residents.archive': ['admin'],
  'archive.request': ['office', 'head_nurse', 'pharmacist', 'nurse'],
  'allergies.read': STAFF_ROLES,
  'allergies.write': MEDICINE_EDITORS,
  'conditions.read': CLINICAL_ROLES,
  'conditions.write': MEDICINE_EDITORS,
  'medications.read': CLINICAL_ROLES,
  'medications.write': MEDICINE_EDITORS,
  'doses.read': CLINICAL_ROLES,
  'doses.record': CLINICAL_ROLES,
  'care.read': CLINICAL_ROLES,
  'care.write': CLINICAL_ROLES,
  'care.delete': ['admin'],
  'photos.read': CLINICAL_ROLES,
  'photos.write': CLINICAL_ROLES,
  'summaries.read': CLINICAL_ROLES,
  'summaries.write': CLINICAL_ROLES,
  'rooms.read': STAFF_ROLES,
  'rooms.manage': ['admin'],
  'placement.write': ['admin', 'office', 'head_nurse'],
  'assignments.manage': ['admin', 'head_nurse'],
  'relatives.read': STAFF_ROLES,
  'relatives.write': ['admin', 'office'],
  'calls.read': STAFF_ROLES,
  'calls.log': STAFF_ROLES,
  'family.notify': ['admin', 'office', 'head_nurse'],
  'users.manage': ['admin'],
  'audit.read': ['admin'],
  // Care log: everyone's (admin, head nurse, pharmacist) or only your own.
  'carelog.read_all': ['admin', 'head_nurse', 'pharmacist'],
  'carelog.read_own': CLINICAL_ROLES,
  // Spreadsheets: export holds health data, import creates residents and medicines.
  'data.export': ['admin', 'head_nurse'],
  'data.import': ['admin', 'head_nurse'],
  'family.read': ['relative'],
};

/** can(user, 'medications.write'): true when the signed-in user's role holds the permission. */
export function can(user, permission) {
  return Boolean(user && PERMISSIONS[permission]?.includes(user.role));
}
