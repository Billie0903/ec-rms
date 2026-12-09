// Reset the Owner Admin's password when it is lost. Nobody can do this from the website,
// on purpose: there is no account above the Owner. Run it on the machine that hosts the app:
//   npm run reset-owner-password
// It asks for the new password twice, saves it, unlocks the account and writes an audit entry.
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { pool, withTransaction } from '../src/config/db.js';
import { passwordRule } from '../src/validators/auth.validator.js';
import { hashPassword } from '../src/services/auth.service.js';
import * as audit from '../src/services/audit.service.js';

const rl = readline.createInterface({ input, output });
try {
  const [[owner]] = await pool.query('SELECT id, full_name, email FROM users WHERE is_owner = 1');
  if (!owner) throw new Error('No Owner account found. Run database/migrations/001-roles-and-owner.sql first.');
  console.log(`Owner account: ${owner.full_name} <${owner.email}>`);

  const password = await rl.question('New password (8+ characters, a letter and a number): ');
  const check = passwordRule.safeParse(password);
  if (!check.success) throw new Error(check.error.issues[0].message);
  if ((await rl.question('Type it again: ')) !== password) throw new Error('The passwords do not match.');

  const hash = await hashPassword(password);
  await withTransaction(async (conn) => {
    await conn.query("UPDATE users SET password_hash = ?, status = 'active' WHERE id = ?", [hash, owner.id]);
    await audit.record({ actorId: null, action: 'user.owner_password_reset', entityType: 'user', entityId: owner.id, ip: 'server-script' }, conn);
  });
  console.log('Done. The Owner can sign in with the new password.');
} catch (err) {
  console.error(`Not changed: ${err.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  await pool.end();
}
