// בשן רדיאטורים — B2B portal + Israel vehicle data proxy
const express = require('express');
const cors = require('cors');
const path = require('path');
const { get, insert, now } = require('./src/db');
const A = require('./src/auth');
const { seedCatalog } = require('./src/seed');
const { lookup } = require('./src/vehicle');

process.env.PUBLIC_URL ||= process.env.RENDER_EXTERNAL_URL || '';
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.get('/status', (_req, res) => res.json({ status: 'running', service: 'Bashan Vehicle API', version: '3.0.0' }));

// Original public endpoint: same path, same response, open to other origins.
app.get('/vehicle/:plate', cors(), async (req, res) => {
  const plate = req.params.plate.replace(/[^0-9]/g, '');
  if (plate.length < 5 || plate.length > 8) return res.status(400).json({ success: false, error: 'מספר לוחית לא תקין' });
  try {
    const data = await lookup(plate, { loose: true });
    if (!data) return res.status(404).json({ success: false, error: `לא נמצא רכב עם לוחית ${plate}` });
    res.json({ success: true, plate, source: 'data.gov.il — משרד התחבורה', data });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ success: false, error: 'שגיאה: ' + e.message });
  }
});

const small = express.json({ limit: '200kb' }), large = express.json({ limit: '12mb' });
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // JSON-only writes plus the SameSite cookie keep other sites from posting on a user's behalf.
  if (!['GET', 'HEAD'].includes(req.method) && !req.is('application/json')) return next(new A.Err(415, 'json_only'));
  next();
}, A.loadUser, (req, res, next) => (req.user && ['/tickets', '/admin/import'].includes(req.path) ? large : small)(req, res, next), (req, _res, next) => { req.body ??= {}; next(); });
const api = require('./src/api').router;
app.use('/api/admin', require('./src/admin'));
app.use('/api', api);
app.use('/api', (_req, _res, next) => next(new A.Err(404, 'not_found')));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m' }));
app.use((err, _req, res, _next) => {
  if (err instanceof A.Err) return res.status(err.status).json({ error: err.code, ...err.info });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: 'invalid' });
  console.error(err);
  res.status(500).json({ error: 'server' });
});

// The first administrator comes from the environment; later changes to the variables do nothing.
async function bootstrap() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: pass } = process.env;
  if (get("SELECT 1 FROM users WHERE role='admin'")) return;
  if (!email || !pass || pass.length < 10) return console.warn('No administrator yet: set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) and restart.');
  insert('users', { email: email.toLowerCase(), name: 'Bashan', role: 'admin', pass: await A.hashPass(pass), created_at: now() });
}
async function start(port = process.env.PORT || 3000) {
  await bootstrap();
  seedCatalog();
  return new Promise(ok => { const s = app.listen(port, () => { console.log(`✅ Bashan portal on port ${s.address().port}`); ok(s); }); });
}
if (require.main === module) start();
module.exports = { app, start };
