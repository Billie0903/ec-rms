import mysql from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  ...env.db,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
  charset: 'utf8mb4',
});

// NOW() and CURRENT_TIMESTAMP follow the center's clock, whatever zone the database server uses.
// A fixed offset works on every MySQL (named zones need extra tables); Vietnam has no daylight saving.
pool.on('connection', (conn) => { conn.query(`SET time_zone = '${centerOffset()}'`); });

function centerOffset() {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: env.centerTimeZone, timeZoneName: 'longOffset' })
    .formatToParts(new Date()).find((p) => p.type === 'timeZoneName').value; // e.g. "GMT+07:00"
  return part === 'GMT' ? '+00:00' : part.replace('GMT', '');
}

/** Run several queries in one transaction: await withTransaction(async (conn) => { ... }) */
export async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
