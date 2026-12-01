// Passwords and login tokens. Moved out of server.js unchanged (only requireAuth became a small factory,
// because it needs groupHome, which is created later during start-up).
const crypto = require('crypto');

// ---- passwords: new passwords are stored hashed (scrypt, built into Node). Older plain-text ones still work. ----
const hashPassword = (pw) => {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(String(pw), salt, 64).toString('hex')}`;
};
const checkPassword = (pw, stored) => {
  if (!stored) return false;
  if (String(stored).startsWith('scrypt$')) {
    const [, salt, hex] = String(stored).split('$');
    if (!salt || !hex) return false;
    const want = Buffer.from(hex, 'hex');
    const got = crypto.scryptSync(String(pw), salt, want.length);
    return want.length === got.length && crypto.timingSafeEqual(want, got);
  }
  return String(stored) === String(pw);          // legacy plain-text account
};
const TEMP_LOGIN_DAYS = 7;
const isExpiredTemp = (u) => {
  if (!u.is_temp || !u.created_at) return false;
  const t = new Date(u.created_at).getTime();
  return Number.isFinite(t) && Date.now() - t > TEMP_LOGIN_DAYS * 86400000;
};

// ===== LOGIN TOKENS (signed with HMAC; no extra packages). Chat needs them so nobody can read another person's messages. =====
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.createHash('sha256').update(`clandeck|${process.env.MYSQLPASSWORD || ''}|${process.env.ADMIN_KEY || ''}`).digest('hex');
if (!process.env.AUTH_SECRET) console.error('WARNING: AUTH_SECRET is not set (add a long random value in Railway Variables). Using a value derived from other secrets for now.');
const signToken = (uid) => {
  const body = Buffer.from(JSON.stringify({ u: String(uid), exp: Date.now() + 30 * 24 * 3600 * 1000 })).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url')}`;
};
const readToken = (t) => {
  try {
    const [body, sig] = String(t || '').split('.');
    if (!body || !sig) return null;
    const want = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
    const a = Buffer.from(sig), b = Buffer.from(want);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p.u : null;
  } catch { return null; }
};
// route guard: needs "Authorization: Bearer <token>" (or ?token= for the live stream); sets req.home = the caller's profile
const makeRequireAuth = (getGroupHome) => async (req, res, next) => {
  try {
    const h = String(req.headers.authorization || '');
    const uid = readToken(h.startsWith('Bearer ') ? h.slice(7) : req.query.token);
    if (!uid) return res.status(401).json({ success: false, error: 'Please log out and log in again' });
    const home = await getGroupHome()(uid);
    if (!home) return res.status(401).json({ success: false, error: 'Please log out and log in again' });
    req.uid = uid; req.home = home;
    next();
  } catch (e) { res.status(500).json({ success: false, error: e.message }); }
};

// a short temporary password to share by WhatsApp / SMS (no 0/o/1/l/i, so it is easy to type)
const makeTempPassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';          // no 0/o/1/l/i to avoid mistakes when typing
  let out = '';
  for (let i = 0; i < 8; i++) out += chars[crypto.randomInt(chars.length)];
  return out;
};

module.exports = { makeTempPassword, hashPassword, checkPassword, TEMP_LOGIN_DAYS, isExpiredTemp, signToken, readToken, makeRequireAuth };