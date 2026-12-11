import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: required('DB_USER'),
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'ec_rms',
  },

  jwt: {
    secret: required('JWT_SECRET'),
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },

  // Uploaded photos. Keep this OUTSIDE any public web folder: files are only served
  // through the authenticated /api/files endpoints. Relative paths start from server/.
  uploadDir: path.resolve(serverRoot, process.env.UPLOAD_DIR || 'uploads'),

  // The center's clock: which day "today's doses" belongs to.
  centerTimeZone: process.env.CENTER_TZ || 'Asia/Ho_Chi_Minh',

  inviteTtlHours: Number(process.env.INVITE_TTL_HOURS || 72),
  resetTtlMinutes: Number(process.env.RESET_TTL_MINUTES || 60),
  // Shown on "Quên mật khẩu?" to people who have no email on their account.
  centerPhone: process.env.CENTER_PHONE || '',

  // AI summaries (Gemini). Without a key the feature is off and its buttons are hidden.
  ai: {
    geminiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  },

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM || 'EC-RMS <no-reply@example.com>',
  },
};

export const isProduction = env.nodeEnv === 'production';
