import { createHash, randomBytes, randomInt, randomUUIDv7, timingSafeEqual } from 'node:crypto';
import type {
  Clock,
  IdGenerator,
  JobLogger,
  SecretGenerator,
} from '../application/ports/system.js';

export const systemClock: Clock = { now: () => new Date() };

/** uuid v7 (ordenável por tempo) — nativo no Node 24. */
export const uuidV7: IdGenerator = { next: () => randomUUIDv7() };

const ALPHANUMERIC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export const cryptoSecrets: SecretGenerator = {
  randomToken: () => randomBytes(32).toString('base64url'),
  randomAlphanumeric: (length) =>
    Array.from({ length }, () => ALPHANUMERIC[randomInt(ALPHANUMERIC.length)]).join(''),
  sha256Hex: (value) => createHash('sha256').update(value, 'utf8').digest('hex'),
  safeEqualHex: (a, b) => {
    const x = Buffer.from(a, 'hex');
    const y = Buffer.from(b, 'hex');
    return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
  },
};

/** Uma linha JSON por evento (Vercel/CLI). Só contagens e durações — nunca dados pessoais. */
export const consoleJobLogger: JobLogger = {
  info: (message, data) => {
    console.log(JSON.stringify({ level: 'info', msg: message, ...data }));
  },
};
