// Copy the demo images in database/sample-photos into the upload folder so the
// photo updates in seed.sql have files. Run: npm run seed:photos
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../src/config/env.js';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database/sample-photos');
await fs.mkdir(env.uploadDir, { recursive: true });
const files = (await fs.readdir(source)).filter((f) => f.endsWith('.jpg'));
for (const f of files) await fs.copyFile(path.join(source, f), path.join(env.uploadDir, f));
console.log(`Copied ${files.length} sample photos to ${env.uploadDir}`);
