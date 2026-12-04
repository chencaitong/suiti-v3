import path from 'node:path';
import { createApiServer } from './server.mjs';

const PORT = Number(process.env.SUITI_PORT || 8787);
const HOST = process.env.SUITI_HOST || '127.0.0.1';
const DB_PATH = process.env.SUITI_DB_PATH || path.resolve(import.meta.dirname, '../data/suiti-v3.sqlite3');
const ORIGINS = (process.env.SUITI_ORIGINS || '*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const { server } = createApiServer({ dbPath: DB_PATH, allowedOrigins: ORIGINS });

server.listen(PORT, HOST, () => {
  console.log(`Suiti v3 API listening on http://${HOST}:${PORT} (db: ${DB_PATH})`);
});
