import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env, isProduction } from './config/env.js';
import apiRoutes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';

export const app = express();

app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        // blob: for photo previews before upload; https: for the sign-in background photo.
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
      },
    },
  }),
);
// Only needed in development (Vite on :5173). In production React is served from the same origin.
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.use('/api', apiRoutes);
app.use('/api', notFoundHandler);

// In production one server does everything: it also serves the built React app
// (client/dist, from `npm run build`) and sends index.html for every other page so
// React Router can handle links like /residents/3.
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (isProduction && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}
app.use(errorHandler);
