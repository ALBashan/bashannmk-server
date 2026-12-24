const express = require('express');
const { all, get, run, insert, update, tx, settings, now } = require('./db');
const A = require('./auth');
const { Err } = A;
const O = require('./orders');
const V = require('./vehicle');
const mail = require('./mail');
const { CATEGORIES, BRANCHES } = require('./catalog');

const r = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve().then(() => fn(req, res)).then(x => { if (!res.headersSent) res.json(x ?? { ok: true }); }).catch(next);

// ---- input helpers
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const need = (v, field, max) => { const s = str(v, max); if (!s) throw new Err(400, 'required', { field }); return s; };
const int = (v, field, min = 0, max = 1e9) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw new Err(400, 'invalid', { field }); return n; };
const email = v => { const s = str(v).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new Err(400, 'invalid', { field: 'email' }); return s; };
const password = v => { if (typeof v !== 'string' || v.length < 8 || v.length > 200) throw new Err(400, 'weak_password'); return v; };
const plateOf = v => { const p = String(v || '').replace(/\D/g, ''); if (p.length < 5 || p.length > 8) throw new Err(400, 'bad_plate'); return p; };
const lang = v => ['ar', 'he', 'en'].includes(v) ? v : 'he';
const own = (table, req, id) => { const x = get(`SELECT * FROM ${table} WHERE id=? AND company_id=?`, Number(id) || 0, req.company.id); if (!x) throw new Err(404, 'not_found'); return x; };

// ---- session
const me = req => {
  const s = settings();
  return {
    user: req.user && { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role, lang: req.user.lang, order_limit: req.user.order_limit },
    company: req.company && { id: req.company.id, name: req.company.name, tax_id: req.company.tax_id, phone: req.company.phone, city: req.company.city, street: req.company.street, status: req.company.status, discount: req.company.discount },
    cart: req.user ? Number(get('SELECT COUNT(*) n FROM cart WHERE user_id=?', req.user.id).n) : 0,
    unseen: req.user ? Number(get('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND seen=0', req.user.id).n) : 0,
    config: { vat: s.vat, return_days: s.return_days, min_order: s.min_order, shipping: s.shipping, free_shipping_from: s.free_shipping_from, demo: s.demo, transfer: !!s.bank_details, categories: CATEGORIES, branches: BRANCHES },
  };
};
const authLimit = A.limit(20, 15);
r.get('/me', wrap(me));
r.post('/register', authLimit, wrap(async (req, res) => {
  const b = req.body, taxId = String(b.tax_id || '').replace(/\D/g, '');
  if (taxId.length !== 9) throw new Err(400, 'invalid', { field: 'tax_id' });
  const u = { email: email(b.email), name: need(b.name, 'name'), phone: need(b.phone, 'phone', 30), pass: await A.hashPass(password(b.password)), role: 'owner', lang: lang(b.lang), created_at: now() };
  const c = { name: need(b.company, 'company'), tax_id: taxId, kind: str(b.kind, 40), phone: u.phone, city: need(b.city, 'city'), street: need(b.street, 'street'), created_at: now() };
  if (get('SELECT 1 FROM users WHERE email=?', u.email)) throw new Err(409, 'email_taken');
  if (get('SELECT 1 FROM companies WHERE tax_id=?', taxId)) throw new Err(409, 'company_exists');
  const id = tx(() => {
    const cid = insert('companies', c);
    insert('addresses', { company_id: cid, label: c.name, contact: u.name, phone: u.phone, city: c.city, street: c.street });
    O.notify(O.staff(), 'company', c.name, 'pending', '#/admin/companies');
    return insert('users', { ...u, company_id: cid });
  });
  A.startSession(req, res, id);
}));
const loginByEmail = A.limit(8, 15, q => String(q.body?.email).toLowerCase());
r.post('/login', authLimit, loginByEmail, wrap(async (req, res) => {
  const u = get('SELECT * FROM users WHERE email=? AND active=1', str(req.body.email).toLowerCase());
  if (!await A.checkPass(req.body.password || '', u?.pass)) throw new Err(401, 'bad_login');
  A.startSession(req, res, u.id);
}));
r.post('/logout', wrap((req, res) => A.endSession(req, res)));
r.post('/forgot', A.limit(5, 15), wrap(req => {
  const u = get('SELECT * FROM users WHERE email=? AND active=1', str(req.body.email).toLowerCase());
  if (u && mail.enabled) mail.send(u.email, 'איפוס סיסמה — פורטל בשן', resetLink(u.id));
  return { mail: mail.enabled };
}));
function resetLink(userId) {
  const t = A.token();
  run('DELETE FROM resets WHERE user_id=?', userId);
  insert('resets', { hash: A.sha(t), user_id: userId, expires: Date.now() + 36e5 * 24 });
  return `${process.env.PUBLIC_URL || ''}/#/reset/${t}`;
}
r.post('/reset', authLimit, wrap(async (req, res) => {
  const row = get('SELECT * FROM resets WHERE hash=? AND expires>?', A.sha(str(req.body.token)), Date.now());
  if (!row) throw new Err(400, 'bad_token');
  const pass = await A.hashPass(password(req.body.password));
  tx(() => { update('users', row.user_id, { pass }); run('DELETE FROM resets WHERE user_id=?', row.user_id); run('DELETE FROM sessions WHERE user_id=?', row.user_id); });
  A.startSession(req, res, row.user_id);
}));
r.patch('/me', A.isMember, wrap(async (req, res) => {
  if (req.viaKey) throw new Err(403, 'forbidden');
  const b = req.body, row = {};
  if (b.lang) row.lang = lang(b.lang);
  if (b.name) row.name = need(b.name, 'name');
  if (b.password) {
    if (!await A.checkPass(b.current || '', req.user.pass)) throw new Err(400, 'bad_login');
    row.pass = await A.hashPass(password(b.password));
  }
  update('users', req.user.id, row);
  if (row.pass) { run('DELETE FROM sessions WHERE user_id=?', req.user.id); A.startSession(req, res, req.user.id); }
}));

// ---- catalogue
const buyerOf = req => req.company?.status === 'approved' ? req.company : null;
function view(p, req) {
  const c = buyerOf(req), staff = req.user?.role === 'admin';
  const o = { id: p.id, sku: p.sku, category: p.category, name_ar: p.name_ar, name_he: p.name_he, name_en: p.name_en, brand: p.brand, oem: p.oem, condition: p.condition, specs: p.specs, image: p.image, stock: p.stock, quote: p.price == null };
  // The list price is public on Bashan's own site; the company price needs an approved account.
  o.list = p.price;
  if (c || staff) { o.price = O.unitPrice(p, c); o.breaks = O.breaksOf(p).map(b => ({ qty: b.qty, price: O.unitPrice(p, c, b.qty) })); }
  return o;
}
const norm = s => String(s || '').toLowerCase().replace(/[\s\-./]/g, '');
function search(q) {
  let rows = all("SELECT * FROM products WHERE active=1 ORDER BY category='other', COALESCE(stock,1)=0, id");
  if (q.category) rows = rows.filter(p => p.category === q.category);
  if (q.condition) rows = rows.filter(p => p.condition === q.condition);
  if (q.brand) rows = rows.filter(p => p.brand === q.brand);
  if (q.stock) rows = rows.filter(p => p.stock > 0);
  if (q.make) {
    const fits = all('SELECT * FROM fitments WHERE make=? COLLATE NOCASE', String(q.make));
    const y = Number(q.year) || 0;
    const ok = new Set(fits.filter(f => (!q.model || V.modelFits(f.model, q.model)) && (!y || ((f.year_from || 0) <= y && (f.year_to || 9999) >= y))).map(f => f.product_id));
    rows = rows.filter(p => ok.has(p.id));
  }
  if (q.q) {
    const fits = {}; for (const f of all('SELECT product_id,make,model FROM fitments')) fits[f.product_id] = (fits[f.product_id] || '') + ' ' + f.make + ' ' + f.model;
    const words = String(q.q).slice(0, 100).split(/\s+/).filter(Boolean).map(norm);
    rows = rows.filter(p => { const h = norm([p.sku, p.oem, p.name_ar, p.name_he, p.name_en, p.brand, p.specs, fits[p.id]].join(' ')); return words.every(w => h.includes(w)); });
  }
  return rows;
}
r.get('/products', wrap(req => {
  const rows = search(req.query), page = Math.max(1, Number(req.query.page) || 1), size = 24;
  return { total: rows.length, pages: Math.ceil(rows.length / size), items: rows.slice((page - 1) * size, page * size).map(p => view(p, req)) };
}));
r.get('/facets', wrap(() => ({
  brands: all("SELECT DISTINCT brand b FROM products WHERE active=1 AND brand<>'' ORDER BY b").map(x => x.b),
  counts: Object.fromEntries(all('SELECT category c, COUNT(*) n FROM products WHERE active=1 GROUP BY c').map(x => [x.c, Number(x.n)])),
  models: all('SELECT DISTINCT make, model FROM fitments ORDER BY make, model'),
  stock: !!get('SELECT 1 FROM products WHERE stock IS NOT NULL LIMIT 1'),
})));
r.get('/products/:id', wrap(req => {
  const p = get('SELECT * FROM products WHERE id=? AND active=1', Number(req.params.id) || 0);
  if (!p) throw new Err(404, 'not_found');
  return { ...view(p, req), fitments: all('SELECT make,model,year_from,year_to FROM fitments WHERE product_id=? ORDER BY make,model', p.id), alert: !!(req.user && get('SELECT 1 FROM alerts WHERE user_id=? AND product_id=?', req.user.id, p.id)) };
}));
r.get('/price-list', A.approved, wrap(req => all('SELECT * FROM products WHERE active=1 ORDER BY sku').map(p => view(p, req))));
r.post('/products/:id/alert', A.isMember, wrap(req => {
  const pid = int(req.params.id, 'id');
  if (!get('SELECT 1 FROM products WHERE id=?', pid)) throw new Err(404, 'not_found');
  if (!run('DELETE FROM alerts WHERE user_id=? AND product_id=?', req.user.id, pid).changes) insert('alerts', { user_id: req.user.id, product_id: pid });
}));
r.get('/plate/:plate', A.limit(30, 10), wrap(async req => {
  const plate = plateOf(req.params.plate);
  let v; try { v = await V.lookup(plate); } catch (e) { console.error('registry:', e.message); throw new Err(502, 'registry_down'); }
  if (!v) throw new Err(404, 'plate_not_found');
  // The chassis number stays on the server; the portal does not need it.
  return { plate, make: V.normalizeMake(v.make), make_raw: v.make, model: v.model, year: Number(v.year) || null, fuel: v.fuel, engine_cc: v.engine_cc, color: v.color };
}));

// ---- cart
r.use(['/cart', '/quick', '/lists', '/checkout'], A.approved, A.canBuy);
function cartView(req) {
  const rows = all('SELECT c.qty, p.* FROM cart c JOIN products p ON p.id=c.product_id WHERE c.user_id=? ORDER BY c.rowid', req.user.id);
  const items = rows.map(p => ({ ...view(p, req), qty: p.qty, active: !!p.active, unit: O.unitPrice(p, req.company, p.qty) }));
  const sub = items.reduce((a, i) => a + (i.unit || 0) * i.qty, 0);
  return { items, delivery: O.totals(sub, 'delivery'), pickup: O.totals(sub, 'pickup'), account: O.account(req.company) };
}
function addToCart(uid, pid, qty) { run('INSERT INTO cart VALUES(?,?,?) ON CONFLICT DO UPDATE SET qty=MIN(9999,qty+excluded.qty)', uid, pid, qty); }
r.get('/cart', wrap(cartView));
r.post('/cart', wrap(req => {
  const p = get('SELECT * FROM products WHERE id=? AND active=1', int(req.body.id, 'id'));
  if (!p) throw new Err(404, 'not_found');
  if (p.price == null) throw new Err(409, 'needs_quote', { sku: p.sku });
  addToCart(req.user.id, p.id, int(req.body.qty ?? 1, 'qty', 1, 9999));
  return { cart: Number(get('SELECT COUNT(*) n FROM cart WHERE user_id=?', req.user.id).n) };
}));
r.put('/cart/:id', wrap(req => {
  const q = int(req.body.qty, 'qty', 0, 9999), id = int(req.params.id, 'id');
  if (q) run('UPDATE cart SET qty=? WHERE user_id=? AND product_id=?', q, req.user.id, id);
  else run('DELETE FROM cart WHERE user_id=? AND product_id=?', req.user.id, id);
  return cartView(req);
}));
r.delete('/cart', wrap(req => { run('DELETE FROM cart WHERE user_id=?', req.user.id); }));
// Quick order: lines of {code, qty}; a code matches a SKU or an OEM number.
r.post('/quick', wrap(req => {
  if (!Array.isArray(req.body.lines) || req.body.lines.length > 500) throw new Err(400, 'invalid', { field: 'lines' });
  const index = new Map();
  for (const p of all('SELECT * FROM products WHERE active=1')) for (const k of [...String(p.oem || '').split(/[,;]/), p.sku]) if (norm(k)) index.set(norm(k), p);
  const added = [], missing = [];
  for (const l of req.body.lines) {
    const p = index.get(norm(l.code)), q = Number(l.qty);
    if (!p || p.price == null || !Number.isInteger(q) || q < 1 || q > 9999) { missing.push(str(String(l.code ?? ''), 60)); continue; }
    addToCart(req.user.id, p.id, q); added.push(p.sku);
  }
  return { added, missing };
}));
r.get('/lists', wrap(req => all('SELECT * FROM lists WHERE company_id=? ORDER BY id DESC', req.company.id).map(l => ({ id: l.id, name: l.name, count: JSON.parse(l.items).length }))));
r.post('/lists', wrap(req => {
  const items = all('SELECT product_id id, qty FROM cart WHERE user_id=?', req.user.id);
  if (!items.length) throw new Err(400, 'cart_empty');
  insert('lists', { company_id: req.company.id, name: need(req.body.name, 'name', 80), items: JSON.stringify(items) });
}));
const fill = (req, items) => { let n = 0; for (const i of items) if (get('SELECT 1 FROM products WHERE id=? AND active=1 AND price IS NOT NULL', i.id)) { addToCart(req.user.id, i.id, i.qty); n++; } return { added: n, skipped: items.length - n }; };
r.post('/lists/:id/load', wrap(req => fill(req, JSON.parse(own('lists', req, req.params.id).items))));
r.delete('/lists/:id', wrap(req => { run('DELETE FROM lists WHERE id=?', own('lists', req, req.params.id).id); }));

// ---- orders
function destination(req) {
  const b = req.body;
  if (b.method === 'pickup') { if (!BRANCHES.includes(b.branch)) throw new Err(400, 'required', { field: 'branch' }); return { branch: b.branch }; }
  if (b.method !== 'delivery') throw new Err(400, 'invalid', { field: 'method' });
  const { label, contact, phone, city, street } = own('addresses', req, b.address);
  return { label, contact, phone, city, street };
}
const payment = v => { if (!['credit', 'transfer'].includes(v)) throw new Err(400, 'invalid', { field: 'payment' }); return v; };
r.post('/checkout', wrap(req => {
  const b = req.body, dest = destination(req);
  const id = tx(() => {
    const items = all('SELECT c.qty q, p.* FROM cart c JOIN products p ON p.id=c.product_id WHERE c.user_id=?', req.user.id).map(({ q, ...product }) => ({ product, qty: q }));
    const oid = O.place({ company: req.company, user: req.user, items, method: b.method, destination: dest, payment: payment(b.payment), po: str(b.po, 60), notes: str(b.notes, 1000) });
    run('DELETE FROM cart WHERE user_id=?', req.user.id);
    return oid;
  });
  return { id, number: O.numberOf(id) };
}));
r.use(['/orders', '/account', '/tickets', '/team', '/addresses', '/vehicles', '/keys', '/notifications'], A.isMember);
r.get('/orders', wrap(req => all('SELECT o.id,o.status,o.total,o.po,o.created_at,o.method,u.name by_name FROM orders o JOIN users u ON u.id=o.user_id WHERE o.company_id=? ORDER BY o.id DESC LIMIT 1000', req.company.id).map(o => ({ ...o, number: O.numberOf(o.id) }))));
r.get('/orders/:id', wrap(req => {
  const o = O.full(own('orders', req, req.params.id));
  if (o.status === 'awaiting_payment') o.bank_details = settings().bank_details;
  return o;
}));
r.post('/orders/:id/:act', A.approved, A.canBuy, wrap(req => tx(() => {
  const o = own('orders', req, req.params.id), act = req.params.act;
  if (act === 'reorder') return fill(req, all('SELECT product_id id, qty FROM order_items WHERE order_id=? AND product_id IS NOT NULL', o.id));
  if (act === 'cancel') {
    if (!['awaiting_approval', 'awaiting_payment', 'new'].includes(o.status)) throw new Err(409, 'too_late');
    if (req.user.role !== 'owner' && o.user_id !== req.user.id) throw new Err(403, 'forbidden');
    O.cancel(o, req.user.name);
    if (o.status !== 'awaiting_approval') O.notify(O.staff(), 'order', O.numberOf(o.id), 'cancelled', '#/admin/order/' + o.id);
    return;
  }
  if (act === 'approve') {
    if (req.user.role !== 'owner') throw new Err(403, 'forbidden');
    if (o.status !== 'awaiting_approval') throw new Err(409, 'bad_status');
    const status = O.release(o, req.company, req.user.name);
    O.notify([o.user_id], 'order', O.numberOf(o.id), status, '#/order/' + o.id);
    return;
  }
  throw new Err(404, 'not_found');
})));

// ---- account statement
r.get('/account', wrap(req => ({ ...O.account(req.company), entries: all('SELECT id,kind,amount,ref,due_at,created_at FROM ledger WHERE company_id=? ORDER BY id', req.company.id) })));

// ---- quotes, repairs, returns: one ticket model with a message thread
const TYPES = ['quote', 'repair', 'return'];
const FIELDS = { quote: ['kind', 'qty', 'plate', 'oem', 'dimensions', 'description'], repair: ['part', 'plate', 'branch', 'date', 'slot', 'description'], return: ['reason', 'description'] };
const ticketNo = t => ({ quote: 'Q', repair: 'S', return: 'R' }[t.type] + (10000 + t.id));
const ticketRow = t => ({ ...t, number: ticketNo(t), details: JSON.parse(t.details) });
const ticketFull = t => ({ ...ticketRow(t), company: get('SELECT id,name,phone FROM companies WHERE id=?', t.company_id), messages: all('SELECT staff,by_name,body,at FROM messages WHERE ticket_id=? ORDER BY id', t.id), photos: all('SELECT id FROM photos WHERE ticket_id=?', t.id).map(p => p.id) });
r.get('/tickets', wrap(req => all('SELECT * FROM tickets WHERE company_id=? ORDER BY id DESC LIMIT 1000', req.company.id).map(ticketRow)));
r.get('/tickets/:id', wrap(req => ticketFull(own('tickets', req, req.params.id))));
r.post('/tickets', A.approved, A.canBuy, wrap(req => {
  const b = req.body, type = b.type;
  if (!TYPES.includes(type)) throw new Err(400, 'invalid', { field: 'type' });
  const details = {}; for (const f of FIELDS[type]) if (b[f] != null) details[f] = str(String(b[f]), f === 'description' ? 3000 : 120);
  need(details.description, 'description');
  const photos = (Array.isArray(b.photos) ? b.photos : []).slice(0, 4).map(p => {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(p);
    if (!m) throw new Err(400, 'invalid', { field: 'photos' });
    return { mime: m[1], data: Buffer.from(m[2], 'base64') };
  });
  let status = 'open', subject, order_id = null;
  if (type === 'repair') {
    if (!BRANCHES.includes(details.branch)) throw new Err(400, 'required', { field: 'branch' });
    if (!/^\d{4}-\d\d-\d\d$/.test(details.date || '') || details.date < now().slice(0, 10) || new Date(details.date + 'T12:00Z').getUTCDay() === 6) throw new Err(400, 'invalid', { field: 'date' });
    subject = need(details.part, 'part');
  } else if (type === 'quote') subject = need(b.subject, 'subject');
  const id = tx(() => {
    if (type === 'return') {
      const o = own('orders', req, b.order_id);
      if (o.status !== 'completed') throw new Err(409, 'not_completed');
      const it = get('SELECT * FROM order_items WHERE id=? AND order_id=?', int(b.item_id, 'item'), o.id);
      if (!it) throw new Err(404, 'not_found');
      details.qty = int(b.qty, 'qty', 1, it.qty); details.item_id = it.id; details.sku = it.sku;
      const already = all("SELECT details FROM tickets WHERE type='return' AND order_id=? AND status<>'rejected' AND status<>'cancelled'", o.id).map(x => JSON.parse(x.details)).filter(x => x.item_id === it.id).reduce((a, x) => a + x.qty, 0);
      if (already + details.qty > it.qty) throw new Err(409, 'already_returned');
      details.refund = Math.round(it.price * details.qty * (1 + o.vat / Math.max(1, o.subtotal + o.shipping)));
      const done = get("SELECT at FROM order_events WHERE order_id=? AND status='completed' ORDER BY id DESC", o.id).at;
      const age = (Date.now() - Date.parse(done)) / 864e5, warranty = ['defect'].includes(details.reason);
      if (!warranty && age > settings().return_days) throw new Err(409, 'return_window');
      // An unused catalogue part inside the window needs nobody's approval; custom-made and faulty parts are inspected.
      if (!warranty && it.product_id) status = 'approved';
      subject = `${it.sku || it.name_en} × ${details.qty}`; order_id = o.id;
    }
    const tid = insert('tickets', { type, company_id: req.company.id, user_id: req.user.id, status, subject, details: JSON.stringify(details), order_id, created_at: now() });
    for (const p of photos) insert('photos', { ticket_id: tid, ...p });
    O.notify(O.staff(), type, ticketNo({ type, id: tid }), status, '#/admin/ticket/' + tid);
    return tid;
  });
  return { id, number: ticketNo({ type, id }), status };
}));
r.post('/tickets/:id/message', A.canBuy, wrap(req => {
  const t = own('tickets', req, req.params.id);
  insert('messages', { ticket_id: t.id, staff: 0, by_name: req.user.name, body: need(req.body.body, 'body', 3000), at: now() });
  O.notify(O.staff(), t.type, ticketNo(t), 'message', '#/admin/ticket/' + t.id);
}));
r.post('/tickets/:id/accept', A.approved, A.canBuy, wrap(req => tx(() => {
  const t = own('tickets', req, req.params.id);
  if (t.status !== 'priced') throw new Err(409, 'bad_status');
  if (t.valid_until && t.valid_until < now().slice(0, 10)) throw new Err(409, 'expired');
  let order;
  if (t.type === 'quote') {
    const d = JSON.parse(t.details), qty = Math.max(1, parseInt(d.qty) || 1);
    order = O.place({ company: req.company, user: req.user, items: [{ custom: { sku: ticketNo(t), name: t.subject }, qty, price: t.price }], method: req.body.method, destination: destination(req), payment: payment(req.body.payment), po: str(req.body.po, 60), ticketId: t.id });
  } else {
    if (req.user.role === 'buyer' && req.user.order_limit != null && O.totals(t.price, 'pickup').total > req.user.order_limit) throw new Err(403, 'over_limit');
  }
  update('tickets', t.id, { status: 'accepted', order_id: order ?? null });
  O.notify(O.staff(), t.type, ticketNo(t), 'accepted', '#/admin/ticket/' + t.id);
  return { order };
})));
r.post('/tickets/:id/cancel', A.canBuy, wrap(req => {
  const t = own('tickets', req, req.params.id);
  if (!['open', 'priced', 'approved'].includes(t.status)) throw new Err(409, 'too_late');
  update('tickets', t.id, { status: t.status === 'priced' ? 'declined' : 'cancelled' });
  O.notify(O.staff(), t.type, ticketNo(t), 'cancelled', '#/admin/ticket/' + t.id);
}));
r.get('/photos/:id', (req, res, next) => {
  const p = get('SELECT p.*, t.company_id FROM photos p JOIN tickets t ON t.id=p.ticket_id WHERE p.id=?', Number(req.params.id) || 0);
  if (!p || !req.user || (req.user.role !== 'admin' && p.company_id !== req.user.company_id)) return next(new Err(404, 'not_found'));
  res.type(p.mime).set('Cache-Control', 'private, max-age=86400').send(Buffer.from(p.data));
});

// ---- company self-administration
r.get('/addresses', wrap(req => all('SELECT * FROM addresses WHERE company_id=? ORDER BY id', req.company.id)));
r.post('/addresses', A.canBuy, wrap(req => { const b = req.body; return { id: insert('addresses', { company_id: req.company.id, label: need(b.label, 'label', 80), contact: str(b.contact), phone: str(b.phone, 30), city: need(b.city, 'city'), street: need(b.street, 'street') }) }; }));
r.delete('/addresses/:id', A.canBuy, wrap(req => { run('DELETE FROM addresses WHERE id=?', own('addresses', req, req.params.id).id); }));
r.get('/vehicles', wrap(req => all('SELECT * FROM vehicles WHERE company_id=? ORDER BY id DESC', req.company.id)));
r.post('/vehicles', A.canBuy, wrap(req => {
  const b = req.body, plate = plateOf(b.plate);
  run('INSERT INTO vehicles(company_id,plate,make,model,year,note) VALUES(?,?,?,?,?,?) ON CONFLICT(company_id,plate) DO UPDATE SET make=excluded.make,model=excluded.model,year=excluded.year,note=excluded.note', req.company.id, plate, need(b.make, 'make', 60), str(b.model, 60), b.year ? int(b.year, 'year', 1950, 2100) : null, str(b.note));
}));
r.delete('/vehicles/:id', A.canBuy, wrap(req => { run('DELETE FROM vehicles WHERE id=?', own('vehicles', req, req.params.id).id); }));
const limitOf = v => v === '' || v == null ? null : int(v, 'order_limit');
const teamRole = v => { if (!['owner', 'buyer', 'viewer'].includes(v)) throw new Err(400, 'invalid', { field: 'role' }); return v; };
r.get('/team', A.isOwner, wrap(req => all('SELECT id,name,email,role,order_limit,active FROM users WHERE company_id=? ORDER BY id', req.company.id)));
r.post('/team', A.isOwner, wrap(async req => {
  const b = req.body, row = { company_id: req.company.id, email: email(b.email), name: need(b.name, 'name'), role: teamRole(b.role), order_limit: limitOf(b.order_limit), pass: await A.hashPass(password(b.password)), lang: req.user.lang, created_at: now() };
  if (get('SELECT 1 FROM users WHERE email=?', row.email)) throw new Err(409, 'email_taken');
  insert('users', row);
}));
r.patch('/team/:id', A.isOwner, wrap(req => {
  const u = own('users', req, req.params.id), b = req.body;
  if (u.id === req.user.id) throw new Err(400, 'not_self');
  const row = {};
  if ('role' in b) row.role = teamRole(b.role);
  if ('order_limit' in b) row.order_limit = limitOf(b.order_limit);
  if ('active' in b) row.active = b.active ? 1 : 0;
  tx(() => { update('users', u.id, row); if (row.active === 0) { run('DELETE FROM sessions WHERE user_id=?', u.id); run('DELETE FROM api_keys WHERE user_id=?', u.id); } });
}));
r.get('/keys', A.isOwner, wrap(req => all('SELECT id,name,last4,created_at FROM api_keys WHERE company_id=?', req.company.id)));
r.post('/keys', A.isOwner, A.approved, wrap(req => { const k = 'bsh_' + A.token(); insert('api_keys', { company_id: req.company.id, user_id: req.user.id, name: need(req.body.name, 'name', 60), hash: A.sha(k), last4: k.slice(-4), created_at: now() }); return { key: k }; }));
r.delete('/keys/:id', A.isOwner, wrap(req => { run('DELETE FROM api_keys WHERE id=?', own('api_keys', req, req.params.id).id); }));

r.get('/notifications', wrap(req => all('SELECT id,kind,ref,status,link,seen,at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 60', req.user.id)));
r.post('/notifications/seen', wrap(req => { run('UPDATE notifications SET seen=1 WHERE user_id=?', req.user.id); }));

module.exports = { router: r, wrap, str, need, int, email, password, ticketNo, ticketFull, ticketRow, resetLink };
