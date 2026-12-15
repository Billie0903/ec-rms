/**
 * URLs of the authenticated image endpoints. The file name changes on every
 * upload, so a short piece of it in ?v= makes browsers fetch the new photo.
 */
export const residentPhotoUrlSql = (alias = 'r') =>
  `IF(${alias}.photo_file IS NULL, NULL, CONCAT('/api/files/residents/', ${alias}.id, '/photo?v=', SUBSTRING(${alias}.photo_file, 9, 8)))`;

/** Staff and relative profile photos. Pass the users table alias used in the query. */
export const userPhotoUrlSql = (alias = 'u') =>
  `IF(${alias}.photo_file IS NULL, NULL, CONCAT('/api/files/users/', ${alias}.id, '/photo?v=', SUBSTRING(${alias}.photo_file, 9, 8)))`;

export const photoUpdateUrl = (id) => `/api/files/photo-updates/${id}`;
