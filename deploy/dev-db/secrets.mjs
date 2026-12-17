// Prints a new deploy/dev-db/.env: every key of the dev database, made here. Run once, on the server.
import { createECDH, createHmac, randomBytes } from 'node:crypto';

const hex = (n) => randomBytes(n).toString('hex');
const jwt = hex(32);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (role) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role, iss: 'supabase', iat: now, exp: now + 10 * 365 * 86_400 })}`;
  return `${body}.${createHmac('sha256', jwt).update(body).digest('base64url')}`;
};
const vapid = createECDH('prime256v1');
vapid.generateKeys();

console.log(
  Object.entries({
    POSTGRES_PASSWORD: hex(24),
    JWT_SECRET: jwt,
    ANON_KEY: token('anon'),
    SERVICE_ROLE_KEY: token('service_role'),
    SECRET_KEY_BASE: hex(32),
    REALTIME_ENC_KEY: hex(8),
    VAPID_PUBLIC_KEY: vapid.getPublicKey('base64url'),
    // Padded: the number may start with zeros.
    VAPID_PRIVATE_KEY: Buffer.concat([Buffer.alloc(32), vapid.getPrivateKey()]).subarray(-32).toString('base64url'),
    VAPID_SUBJECT: 'mailto:contact@remeed.fr',
    PUSH_CRON_SECRET: hex(32),
    SENSOR_KEY: randomBytes(32).toString('base64'),
  })
    .map(([k, v]) => `${k}=${v}`)
    .join('\n'),
);
