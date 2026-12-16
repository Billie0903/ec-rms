// First-run database setup for a fresh hosted MySQL (used by the demo deployment).
// If the database has no `users` table yet, it imports database/schema.sql and,
// when DEMO_SEED=true, database/seed.sql (fake demo people, password Demo@1234).
// It never touches a database that already has tables, so restarts keep the data.
// Run by hand: npm run setup-db   (or automatically on start with DB_AUTO_SETUP=true)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';

const databaseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database');

// schema.sql and seed.sql name the database ec_rms; use the configured name instead.
async function readSql(file) {
  const sql = await fs.readFile(path.join(databaseDir, file), 'utf8');
  return sql
    .replace(/CREATE DATABASE IF NOT EXISTS ec_rms\b/g, `CREATE DATABASE IF NOT EXISTS \`${env.db.database}\``)
    .replace(/^USE ec_rms;/gm, `USE \`${env.db.database}\`;`);
}

async function copySamplePhotos() {
  const source = path.join(databaseDir, 'sample-photos');
  await fs.mkdir(env.uploadDir, { recursive: true });
  const files = (await fs.readdir(source)).filter((f) => f.endsWith('.jpg'));
  for (const f of files) {
    const target = path.join(env.uploadDir, f);
    try { await fs.access(target); } catch { await fs.copyFile(path.join(source, f), target); }
  }
}

export async function setupDatabase({ seed = process.env.DEMO_SEED === 'true' } = {}) {
  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    multipleStatements: true,
    charset: 'utf8mb4',
  });
  try {
    const [rows] = await conn.query(
      'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ? AND table_name = ?',
      [env.db.database, 'users'],
    );
    if (rows[0].n > 0) {
      console.log(`Database ${env.db.database} already has tables; nothing imported.`);
    } else {
      console.log(`Importing schema.sql into ${env.db.database}...`);
      await conn.query(await readSql('schema.sql'));
      if (seed) {
        console.log('Importing seed.sql (fake demo data)...');
        await conn.query(await readSql('seed.sql'));
      }
    }
  } finally {
    await conn.end();
  }
  // The demo photos live on the server's disk, which many hosts wipe on every deploy.
  if (seed) await copySamplePhotos();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  setupDatabase().then(() => process.exit(0), (err) => { console.error(err.message); process.exit(1); });
}
