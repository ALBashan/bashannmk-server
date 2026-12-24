const { all, get, run, insert, update, settings, now } = require('./db');
const { Err } = require('./auth');
const mail = require('./mail');

const breaksOf = p => JSON.parse(p.breaks || '[]').sort((a, b) => a.qty - b.qty);
// Company discount first, then the volume break for the quantity.
function unitPrice(p, company, qty = 1) {
  if (p.price == null) return null;
  const pct = breaksOf(p).filter(b => qty >= b.qty).at(-1)?.pct || 0;
  return Math.round(p.price * (1 - (company?.discount || 0) / 100) * (1 - pct / 100));
}

function balance(companyId) { return Number(get('SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE company_id=?', companyId).s); }
function account(company) {
  const b = balance(company.id);
  // Credits settle the oldest debits first.
  let paid = -Number(get('SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE company_id=? AND amount<0', company.id).s);
  let overdue = 0; const n = now();
  for (const d of all('SELECT amount,due_at,created_at FROM ledger WHERE company_id=? AND amount>0 ORDER BY COALESCE(due_at,created_at),id', company.id)) {
    const open = Math.max(0, d.amount - paid); paid = Math.max(0, paid - d.amount);
    if (d.due_at && d.due_at < n) overdue += open;
  }
  return { balance: b, overdue, limit: company.credit_limit, available: Math.max(0, company.credit_limit - b), terms_days: company.terms_days };
}

function notify(userIds, kind, ref, status, link) {
  for (const id of new Set(userIds)) {
    insert('notifications', { user_id: id, kind, ref, status, link, at: now() });
    if (mail.enabled) {
      const u = get('SELECT email,lang FROM users WHERE id=?', id);
      const line = { ar: 'يوجد تحديث جديد في بوابة باشان', he: 'יש עדכון חדש בפורטל בשן', en: 'There is an update in the Bashan portal' }[u.lang];
      mail.send(u.email, `${line} ${ref || ''}`, `${line}: ${ref || ''}\n${process.env.PUBLIC_URL || ''}/${link || ''}`);
    }
  }
}
const staff = () => all("SELECT id FROM users WHERE role='admin' AND active=1").map(u => u.id);
const owners = cid => all("SELECT id FROM users WHERE company_id=? AND role='owner' AND active=1", cid).map(u => u.id);

const numberOf = id => 'B' + (100000 + id);
function event(id, status, by, note) { insert('order_events', { order_id: id, status, by_name: by, note, at: now() }); }

function charge(company, amount, ref) {
  const due = new Date(Date.now() + company.terms_days * 864e5).toISOString();
  insert('ledger', { company_id: company.id, kind: 'charge', amount, ref, due_at: due, created_at: now() });
}

function totals(subtotal, method) {
  const s = settings();
  const shipping = method === 'delivery' && !(s.free_shipping_from && subtotal >= s.free_shipping_from) ? s.shipping : 0;
  const vat = Math.round((subtotal + shipping) * s.vat / 100);
  return { subtotal, shipping, vat, total: subtotal + shipping + vat };
}

// Moves an order into fulfilment, charging the account when it is on credit. Call inside tx().
function release(order, company, by) {
  if (order.payment === 'credit') {
    if (order.total > account(company).available) throw new Err(409, 'credit_exceeded');
    charge(company, order.total, numberOf(order.id));
  }
  const status = order.payment === 'credit' ? 'new' : 'awaiting_payment';
  update('orders', order.id, { status });
  event(order.id, status, by);
  notify(staff(), 'order', numberOf(order.id), status, '#/admin/order/' + order.id);
  return status;
}

// items: [{product, qty}] from the catalogue, or [{custom:{name}, qty, price}] from an accepted quote.
function place({ company, user, items, method, destination, payment, po, notes, ticketId }) {
  if (!items.length) throw new Err(400, 'cart_empty');
  const s = settings();
  if (payment === 'transfer' && !s.bank_details) throw new Err(400, 'transfer_unavailable');
  const lines = items.map(({ product: p, custom, qty, price }) => {
    if (custom) return { sku: custom.sku, name_ar: custom.name, name_he: custom.name, name_en: custom.name, qty, price };
    if (!p.active) throw new Err(409, 'unavailable', { sku: p.sku });
    if (p.price == null) throw new Err(409, 'needs_quote', { sku: p.sku });
    if (qty > p.stock) throw new Err(409, 'stock', { sku: p.sku, stock: p.stock });
    return { product_id: p.id, sku: p.sku, name_ar: p.name_ar, name_he: p.name_he, name_en: p.name_en, qty, price: unitPrice(p, company, qty) };
  });
  const t = totals(lines.reduce((a, l) => a + l.price * l.qty, 0), method);
  if (!ticketId && t.subtotal < s.min_order) throw new Err(400, 'min_order', { min: s.min_order });
  const id = insert('orders', { company_id: company.id, user_id: user.id, status: 'awaiting_approval', method, destination: JSON.stringify(destination), payment, po, notes, ...t, ticket_id: ticketId, created_at: now() });
  for (const l of lines) {
    insert('order_items', { order_id: id, ...l });
    if (l.product_id) run('UPDATE products SET stock=stock-? WHERE id=?', l.qty, l.product_id);
  }
  const order = get('SELECT * FROM orders WHERE id=?', id);
  if (user.role === 'buyer' && user.order_limit != null && t.total > user.order_limit) {
    event(id, 'awaiting_approval', user.name);
    notify(owners(company.id), 'order', numberOf(id), 'awaiting_approval', '#/order/' + id);
  } else release(order, company, user.name);
  return id;
}

function cancel(order, by, note) {
  if (['cancelled', 'completed'].includes(order.status)) throw new Err(409, 'bad_status');
  for (const i of all('SELECT * FROM order_items WHERE order_id=? AND product_id IS NOT NULL', order.id)) run('UPDATE products SET stock=stock+? WHERE id=?', i.qty, i.product_id);
  if (!['awaiting_approval', 'awaiting_payment'].includes(order.status))
    insert('ledger', { company_id: order.company_id, kind: 'cancel', amount: -order.total, ref: numberOf(order.id), created_at: now() });
  update('orders', order.id, { status: 'cancelled' });
  event(order.id, 'cancelled', by, note);
}

function full(o) {
  const c = get('SELECT * FROM companies WHERE id=?', o.company_id);
  return {
    ...o, number: numberOf(o.id), destination: JSON.parse(o.destination),
    company: { id: c.id, name: c.name, tax_id: c.tax_id, phone: c.phone, city: c.city, street: c.street },
    by: get('SELECT name FROM users WHERE id=?', o.user_id).name,
    items: all('SELECT * FROM order_items WHERE order_id=?', o.id),
    events: all('SELECT status,by_name,note,at FROM order_events WHERE order_id=? ORDER BY id', o.id),
  };
}
module.exports = { unitPrice, breaksOf, balance, account, notify, staff, owners, numberOf, event, charge, totals, release, place, cancel, full };
