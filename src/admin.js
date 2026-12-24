const express = require('express');
const { all, get, run, insert, update, tx, settings, setSetting, DEFAULTS, now } = require('./db');
const A = require('./auth');
const { Err } = A;
const O = require('./orders');
const { wrap, str, need, int, ticketNo, ticketFull, ticketRow, resetLink } = require('./api');
const { CATEGORIES } = require('./catalog');

const r = express.Router();
r.use(A.isAdmin);
const find = (t, id) => { const x = get(`SELECT * FROM ${t} WHERE id=?`, Number(id) || 0); if (!x) throw new Err(404, 'not_found'); return x; };
const members = cid => all('SELECT id FROM users WHERE company_id=? AND active=1', cid).map(u => u.id);

r.get('/summary', wrap(() => {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const n = (sql, ...p) => Number(get(sql, ...p).n || 0);
  return {
    pending: n("SELECT COUNT(*) n FROM companies WHERE status='pending'"),
    open_orders: n("SELECT COUNT(*) n FROM orders WHERE status IN('new','awaiting_payment','preparing','shipped','ready')"),
    open_tickets: n("SELECT COUNT(*) n FROM tickets WHERE status IN('open','accepted','approved','received')"),
    sales30: n("SELECT SUM(subtotal) n FROM orders WHERE created_at>? AND status NOT IN('cancelled','awaiting_approval','awaiting_payment')", since),
    receivable: n('SELECT SUM(amount) n FROM ledger'),
    low: all('SELECT id,sku,name_ar,name_he,name_en,stock FROM products WHERE active=1 AND stock<=3 ORDER BY stock,id LIMIT 12'),
  };
}));

// ---- orders
const NEXT = { awaiting_payment: ['cancelled'], new: ['preparing', 'cancelled'], preparing: ['shipped', 'ready', 'cancelled'], shipped: ['completed'], ready: ['completed'], awaiting_approval: ['cancelled'] };
r.get('/orders', wrap(() => all('SELECT o.id,o.status,o.total,o.created_at,o.method,c.name company FROM orders o JOIN companies c ON c.id=o.company_id ORDER BY o.id DESC LIMIT 1000').map(o => ({ ...o, number: O.numberOf(o.id) }))));
r.get('/orders/:id', wrap(req => { const o = O.full(find('orders', req.params.id)); return { ...o, next: (NEXT[o.status] || []).filter(s => !(s === 'shipped' && o.method === 'pickup') && !(s === 'ready' && o.method === 'delivery')) }; }));
r.post('/orders/:id/status', wrap(req => tx(() => {
  const o = find('orders', req.params.id), s = req.body.status, note = str(req.body.note, 500);
  if (!NEXT[o.status]?.includes(s)) throw new Err(409, 'bad_status');
  if (s === 'cancelled') O.cancel(o, req.user.name, note);
  else { update('orders', o.id, { status: s, ...(req.body.tracking ? { tracking: str(req.body.tracking, 120) } : {}) }); O.event(o.id, s, req.user.name, note); }
  O.notify([o.user_id, ...O.owners(o.company_id)], 'order', O.numberOf(o.id), s, '#/order/' + o.id);
})));
r.post('/orders/:id/paid', wrap(req => tx(() => {
  const o = find('orders', req.params.id), c = find('companies', o.company_id);
  if (o.status !== 'awaiting_payment') throw new Err(409, 'bad_status');
  O.charge(c, o.total, O.numberOf(o.id));
  insert('ledger', { company_id: c.id, kind: 'payment', amount: -o.total, ref: str(req.body.ref, 80) || O.numberOf(o.id), created_at: now() });
  update('orders', o.id, { status: 'new' }); O.event(o.id, 'new', req.user.name);
  O.notify([o.user_id, ...O.owners(c.id)], 'order', O.numberOf(o.id), 'new', '#/order/' + o.id);
})));

// ---- companies
r.get('/companies', wrap(() => all('SELECT * FROM companies ORDER BY status<>\'pending\', name').map(c => ({ ...c, ...O.account(c), users: all('SELECT id,name,email,phone,role FROM users WHERE company_id=?', c.id) }))));
r.patch('/companies/:id', wrap(req => tx(() => {
  const c = find('companies', req.params.id), b = req.body, row = {};
  if ('status' in b) { if (!['pending', 'approved', 'suspended'].includes(b.status)) throw new Err(400, 'invalid', { field: 'status' }); row.status = b.status; }
  if ('discount' in b) { const d = Number(b.discount); if (!(d >= 0 && d <= 90)) throw new Err(400, 'invalid', { field: 'discount' }); row.discount = d; }
  if ('credit_limit' in b) row.credit_limit = int(b.credit_limit, 'credit_limit');
  if ('terms_days' in b) row.terms_days = int(b.terms_days, 'terms_days', 0, 365);
  update('companies', c.id, row);
  if (row.status && row.status !== c.status) O.notify(members(c.id), 'company', c.name, row.status, '#/dashboard');
})));
r.post('/companies/:id/payment', wrap(req => {
  const c = find('companies', req.params.id);
  insert('ledger', { company_id: c.id, kind: 'payment', amount: -int(req.body.amount, 'amount', 1), ref: need(req.body.ref, 'ref', 80), created_at: now() });
  O.notify(O.owners(c.id), 'payment', str(req.body.ref, 80), 'received', '#/account');
}));
r.post('/users/:id/reset-link', wrap(req => ({ link: resetLink(find('users', req.params.id).id) })));

// ---- products
function product(b) {
  const row = {};
  if ('sku' in b) row.sku = need(b.sku, 'sku', 60);
  if ('category' in b) { if (!CATEGORIES.includes(b.category)) throw new Err(400, 'invalid', { field: 'category' }); row.category = b.category; }
  for (const f of ['name_ar', 'name_he', 'name_en', 'brand', 'oem', 'specs']) if (f in b) row[f] = str(b[f], 500);
  if ('image' in b) { row.image = str(b.image, 500); if (row.image && !/^(https:\/\/|\/parts\/)/.test(row.image)) throw new Err(400, 'invalid', { field: 'image' }); }
  if ('condition' in b) row.condition = b.condition === 'refurb' ? 'refurb' : 'new';
  if ('price' in b) row.price = b.price === '' || b.price == null ? null : int(b.price, 'price');
  if ('stock' in b) row.stock = b.stock === '' || b.stock == null ? null : int(b.stock, 'stock');
  if ('active' in b) row.active = b.active ? 1 : 0;
  if ('breaks' in b) { if (!Array.isArray(b.breaks)) throw new Err(400, 'invalid', { field: 'breaks' }); row.breaks = JSON.stringify(b.breaks.map(x => { const pct = Number(x.pct); if (!(pct > 0 && pct <= 90)) throw new Err(400, 'invalid', { field: 'breaks' }); return { qty: int(x.qty, 'breaks', 2), pct }; })); }
  return row;
}
function save(b, id) {
  const row = product(b), old = id && find('products', id);
  const clash = row.sku && get('SELECT id FROM products WHERE sku=?', row.sku);
  if (clash && clash.id !== id) throw new Err(409, 'sku_taken');
  if (id) update('products', id, row);
  else { need(row.sku, 'sku'); need(row.category, 'category'); if (!row.name_ar && !row.name_he && !row.name_en) throw new Err(400, 'required', { field: 'name' }); id = insert('products', row); }
  if (Array.isArray(b.fitments)) {
    run('DELETE FROM fitments WHERE product_id=?', id);
    for (const f of b.fitments) insert('fitments', { product_id: id, make: need(f.make, 'fitments', 60), model: need(f.model, 'fitments', 60), year_from: f.year_from ? int(f.year_from, 'fitments', 1950, 2100) : null, year_to: f.year_to ? int(f.year_to, 'fitments', 1950, 2100) : null });
  }
  if (old && old.stock === 0 && row.stock > 0) {
    O.notify(all('SELECT user_id FROM alerts WHERE product_id=?', id).map(a => a.user_id), 'stock', old.sku, 'back', '#/product/' + id);
    run('DELETE FROM alerts WHERE product_id=?', id);
  }
  return id;
}
const editable = p => ({ ...p, breaks: JSON.parse(p.breaks), fitments: all('SELECT make,model,year_from,year_to FROM fitments WHERE product_id=?', p.id) });
r.get('/products', wrap(req => {
  if (req.query.all) return all('SELECT * FROM products ORDER BY id').map(editable);
  const like = `%${str(req.query.q, 100).replace(/[\\%_]/g, '\\$&')}%`, page = Math.max(1, Number(req.query.page) || 1), size = 100;
  const where = "WHERE COALESCE(sku,'')||' '||COALESCE(oem,'')||' '||COALESCE(name_he,'')||' '||COALESCE(name_en,'')||' '||COALESCE(specs,'') LIKE ? ESCAPE '\\'";
  const total = Number(get(`SELECT COUNT(*) n FROM products ${where}`, like).n);
  return { total, pages: Math.ceil(total / size), items: all(`SELECT * FROM products ${where} ORDER BY id LIMIT ? OFFSET ?`, like, size, (page - 1) * size) };
}));
r.get('/products/:id', wrap(req => editable(find('products', req.params.id))));
r.post('/products', wrap(req => ({ id: tx(() => save(req.body)) })));
r.patch('/products/:id', wrap(req => { tx(() => save(req.body, find('products', req.params.id).id)); }));
// Upsert by SKU; one bad row rejects the whole file so it is never half applied.
r.post('/import', wrap(req => {
  const rows = req.body.rows; if (!Array.isArray(rows) || !rows.length || rows.length > 20000) throw new Err(400, 'invalid', { field: 'rows' });
  return tx(() => {
    let created = 0, updated = 0;
    rows.forEach((b, i) => {
      try { const id = get('SELECT id FROM products WHERE sku=?', str(b.sku, 60))?.id; save(b, id); id ? updated++ : created++; }
      catch (e) { if (e instanceof Err) throw new Err(400, 'import_row', { row: i + 2, field: e.info?.field || e.code }); throw e; }
    });
    return { created, updated };
  });
}));

// ---- tickets
const TNEXT = { quote: { open: ['rejected'], priced: ['rejected'] }, repair: { open: ['received', 'rejected'], received: ['rejected'], accepted: ['ready'], ready: ['closed'] }, return: { open: ['approved', 'rejected'], approved: ['received', 'rejected'], received: ['credited', 'rejected'] } };
r.get('/tickets', wrap(() => all('SELECT t.*, c.name company FROM tickets t JOIN companies c ON c.id=t.company_id ORDER BY t.id DESC LIMIT 1000').map(ticketRow)));
r.get('/tickets/:id', wrap(req => { const t = find('tickets', req.params.id); return { ...ticketFull(t), next: TNEXT[t.type][t.status] || [], can_price: canPrice(t) }; }));
const canPrice = t => (t.type === 'quote' && ['open', 'priced'].includes(t.status)) || (t.type === 'repair' && ['received', 'priced'].includes(t.status));
const tell = (t, s) => O.notify([t.user_id, ...O.owners(t.company_id)], t.type, ticketNo(t), s, '#/ticket/' + t.id);
r.post('/tickets/:id/message', wrap(req => { const t = find('tickets', req.params.id); insert('messages', { ticket_id: t.id, staff: 1, by_name: req.user.name, body: need(req.body.body, 'body', 3000), at: now() }); tell(t, 'message'); }));
r.post('/tickets/:id/price', wrap(req => {
  const t = find('tickets', req.params.id); if (!canPrice(t)) throw new Err(409, 'bad_status');
  const valid = str(req.body.valid_until, 10); if (valid && !/^\d{4}-\d\d-\d\d$/.test(valid)) throw new Err(400, 'invalid', { field: 'valid_until' });
  update('tickets', t.id, { status: 'priced', price: int(req.body.price, 'price', 1), valid_until: valid || null }); tell(t, 'priced');
}));
r.post('/tickets/:id/status', wrap(req => tx(() => {
  const t = find('tickets', req.params.id), s = req.body.status;
  if (!TNEXT[t.type][t.status]?.includes(s)) throw new Err(409, 'bad_status');
  update('tickets', t.id, { status: s });
  if (t.type === 'repair' && s === 'ready' && t.price) O.charge(find('companies', t.company_id), O.totals(t.price, 'pickup').total, ticketNo(t));
  if (t.type === 'return' && s === 'credited') {
    const d = JSON.parse(t.details), it = find('order_items', d.item_id);
    insert('ledger', { company_id: t.company_id, kind: 'refund', amount: -d.refund, ref: ticketNo(t), created_at: now() });
    if (d.reason !== 'defect' && it.product_id) run('UPDATE products SET stock=stock+? WHERE id=?', d.qty, it.product_id);
  }
  tell(t, s);
})));

r.get('/settings', wrap(() => settings()));
r.put('/settings', wrap(req => {
  for (const k of ['vat', 'shipping', 'free_shipping_from', 'min_order', 'return_days']) if (k in req.body) { const n = Number(req.body[k]); if (!(n >= 0)) throw new Err(400, 'invalid', { field: k }); setSetting(k, n); }
  if ('bank_details' in req.body) setSetting('bank_details', str(req.body.bank_details, 600));
}));
module.exports = r;
