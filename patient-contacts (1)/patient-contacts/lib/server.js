// Shared server helpers: password/token auth and the Redis (Upstash) REST client.
const crypto = require('crypto');

const KEY = 'patient-contacts:db';
const secret = () => process.env.AUTH_SECRET || '';
const hmac = (s) => crypto.createHmac('sha256', secret()).update(s).digest('hex');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEq = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

function configured() {
  return !!(process.env.APP_PASSWORD && process.env.AUTH_SECRET);
}
function makeToken() {
  const exp = String(Date.now() + 30 * 864e5); // valid 30 days
  return exp + '.' + hmac(exp);
}
function isAuthed(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const [exp, sig] = t.split('.');
  return !!(exp && sig && secret() && Number(exp) > Date.now() && safeEq(sig, hmac(exp)));
}
async function redis(cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const tok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !tok) {
    if (process.env.VERCEL) throw new Error('Redis is not connected');
    // local development only: keep data in a file instead of Redis
    const fs = require('fs'), f = require('path').join(process.cwd(), '.local-data.json');
    const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
    if (cmd[0] === 'GET') return all[cmd[1]] || null;
    all[cmd[1]] = cmd[2]; fs.writeFileSync(f, JSON.stringify(all)); return 'OK';
  }
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

module.exports = { KEY, configured, makeToken, isAuthed, redis, safeEq };
