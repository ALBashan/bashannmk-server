const crypto = require('crypto');
const { promisify } = require('util');
const { get, run, insert } = require('./db');
const scrypt = promisify(crypto.scrypt);

class Err extends Error { constructor(status, code, info) { super(code); this.status = status; this.code = code; this.info = info; } }
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');

async function hashPass(p) { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + (await scrypt(p, salt, 64)).toString('hex'); }
const DUMMY = '00'.repeat(16) + ':' + '00'.repeat(64);
async function checkPass(p, stored) {
  const [salt, h] = (stored || DUMMY).split(':');
  const ok = crypto.timingSafeEqual(await scrypt(String(p), Buffer.from(salt, 'hex'), 64), Buffer.from(h, 'hex'));
  return ok && !!stored;
}

const WEEK = 7 * 864e5;
function startSession(req, res, userId) {
  const t = token();
  run('DELETE FROM sessions WHERE expires<?', Date.now());
  insert('sessions', { hash: sha(t), user_id: userId, expires: Date.now() + WEEK });
  res.cookie('sid', t, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: WEEK, path: '/' });
}
const sid = req => /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || '')?.[1];
function endSession(req, res) { const t = sid(req); if (t) run('DELETE FROM sessions WHERE hash=?', sha(t)); res.clearCookie('sid', { path: '/' }); }

function loadUser(req, _res, next) {
  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
  let id;
  if (bearer) { id = get('SELECT user_id FROM api_keys WHERE hash=?', sha(bearer))?.user_id; req.viaKey = true; if (!id) return next(new Err(401, 'login')); }
  else { const t = sid(req); if (t) id = get('SELECT user_id FROM sessions WHERE hash=? AND expires>?', sha(t), Date.now())?.user_id; }
  if (id) {
    const u = get('SELECT * FROM users WHERE id=? AND active=1', id);
    if (u) { req.user = u; req.company = u.company_id ? get('SELECT * FROM companies WHERE id=?', u.company_id) : null; }
  }
  next();
}
const guard = test => (req, _res, next) => next(!req.user ? new Err(401, 'login') : test(req) ? undefined : new Err(403, 'forbidden'));
const isAdmin = guard(r => r.user.role === 'admin' && !r.viaKey);
const isMember = guard(r => !!r.company);
const approved = (req, _res, next) => next(!req.user ? new Err(401, 'login') : req.company?.status === 'approved' ? undefined : new Err(403, 'not_approved'));
const canBuy = guard(r => r.company && r.user.role !== 'viewer');
const isOwner = guard(r => r.user.role === 'owner' && !r.viaKey);

// Render sits behind Cloudflare, which always overwrites this header; the hop count in X-Forwarded-For varies there.
const clientIp = r => (process.env.RENDER && r.headers['cf-connecting-ip']) || r.ip;
// In-memory limiter: enough for a single process.
function limit(max, minutes, key = clientIp) {
  const hits = new Map();
  setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (v.until < n) hits.delete(k); }, 6e4).unref();
  return (req, _res, next) => {
    const k = key(req), n = Date.now(); let h = hits.get(k);
    if (!h || h.until < n) hits.set(k, h = { n: 0, until: n + minutes * 6e4 });
    next(++h.n > max ? new Err(429, 'slow_down') : undefined);
  };
}
module.exports = { Err, sha, token, hashPass, checkPass, startSession, endSession, loadUser, isAdmin, isMember, approved, canBuy, isOwner, limit };
