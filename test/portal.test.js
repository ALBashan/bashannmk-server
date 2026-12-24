process.env.DB_FILE = ':memory:'; process.env.SEED_CATALOG = '0'; process.env.ADMIN_EMAIL = 'a@x.co'; process.env.ADMIN_PASSWORD = 'admin-pass-1';
const test = require('node:test'), assert = require('node:assert/strict'), http = require('http');
const REC = { mispar_rechev: 12345678, tozeret_nm: 'טויוטה יפן', kinuy_mishari: 'COROLLA HSD', shnat_yitzur: 2016, misgeret: 'SECRETVIN' };
const gov = http.createServer((q, s) => { const u = new URL(q.url, 'http://x'), f = u.searchParams.get('filters'); s.end(JSON.stringify({ result: { records: f ? (f.includes('12345678') ? [REC] : []) : [REC] } })); });
let base, srv;
const client = (key) => { let cookie = ''; return async (m, p, b) => { const r = await fetch(base + '/api' + p, { method: m, headers: { ...(b || m !== 'GET' ? { 'content-type': 'application/json' } : {}), cookie, ...(key ? { authorization: 'Bearer ' + key } : {}) }, body: m === 'GET' ? undefined : JSON.stringify(b || {}) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { s: r.status, ...(await r.json().then(j => Array.isArray(j) ? { list: j } : j)) }; }; };
test.before(async () => { await new Promise(r => gov.listen(0, r)); process.env.GOV_API = `http://127.0.0.1:${gov.address().port}/`; srv = await require('../index').start(0); base = 'http://127.0.0.1:' + srv.address().port; });
test.after(() => { gov.close(); srv?.close(); });

test('customer can run the whole cycle alone', async () => {
  const A = client(), C = client(), guest = client(), D = client();
  assert.equal((await A('POST', '/login', { email: 'a@x.co', password: 'admin-pass-1' })).s, 200);
  assert.equal((await guest('GET', '/admin/orders')).s, 401);
  const imp = await A('POST', '/admin/import', { rows: [{ sku: 'R1', category: 'radiator', name_en: 'Rad', oem: 'AB-1', price: 10000, stock: 10, breaks: [{ qty: 5, pct: 10 }], fitments: [{ make: 'טויוטה', model: 'Corolla', year_from: 2013, year_to: 2018 }] }, { sku: 'T1', category: 'turbo', name_en: 'Turbo', price: null, stock: 0 }] });
  assert.equal(imp.created, 2);
  const bad = await A('POST', '/admin/import', { rows: [{ sku: 'OK', category: 'fan', name_en: 'x' }, { sku: 'NO', category: 'zzz', name_en: 'x' }] });
  assert.deepEqual([bad.error, bad.row], ['import_row', 3]);
  assert.equal((await guest('GET', '/products?q=OK')).total, 0);

  const reg = (c, n) => c('POST', '/register', { company: 'Co' + n, tax_id: '51234567' + n, city: 'Haifa', street: 'S 1', name: 'N', phone: '050', email: `c${n}@x.co`, password: 'password1' });
  assert.equal((await reg(C, 1)).s, 200); assert.equal((await reg(D, 2)).s, 200);
  assert.equal((await C('GET', '/admin/orders')).s, 403);
  assert.equal((await guest('GET', '/products')).items[0].price, undefined);
  assert.equal((await C('GET', '/products')).items[0].price, undefined);
  assert.equal((await guest('GET', '/products')).items[0].list, 10000);
  assert.equal((await C('POST', '/cart', { id: 1, qty: 1 })).error, 'not_approved');
  for (const id of [1, 2]) assert.equal((await A('PATCH', '/admin/companies/' + id, { status: 'approved', discount: 20, credit_limit: 100000 })).s, 200);

  const car = await C('GET', '/plate/123-45-678');
  assert.equal(car.make, 'טויוטה'); assert.ok(!JSON.stringify(car).includes('SECRETVIN'));
  assert.equal((await C('GET', '/plate/9999999')).error, 'plate_not_found');
  assert.equal((await C('GET', `/products?make=${encodeURIComponent(car.make)}&model=${encodeURIComponent(car.model)}&year=2016`)).total, 1);
  assert.equal((await C('GET', `/products?make=${encodeURIComponent('טויוטה')}&model=Corolla&year=2020`)).total, 0);

  assert.deepEqual((await C('POST', '/quick', { lines: [{ code: 'ab1', qty: 5 }, { code: 'zz', qty: 1 }, { code: 'T1', qty: 1 }] })).missing, ['zz', 'T1']);
  const cart = await C('GET', '/cart');
  assert.equal(cart.pickup.subtotal, 36000); assert.equal(cart.pickup.total, 42480); // 100 - 20% - 10% = 72 x 5, + 18%
  const o = await C('POST', '/checkout', { method: 'pickup', branch: 'haifa', payment: 'credit' });
  assert.equal((await C('GET', '/account')).balance, 42480);
  assert.equal((await C('GET', '/products/1')).stock, 5);
  assert.equal((await D('GET', '/orders/' + o.id)).s, 404);
  assert.equal((await D('POST', `/orders/${o.id}/cancel`)).s, 404);
  await C('POST', `/orders/${o.id}/reorder`);
  await C('POST', '/cart', { id: 1, qty: 1 });
  assert.equal((await C('POST', '/checkout', { method: 'pickup', branch: 'haifa', payment: 'credit' })).error, 'stock');
  assert.equal((await C('POST', '/checkout', { method: 'pickup', branch: 'haifa', payment: 'transfer' })).error, 'transfer_unavailable');
  await C('DELETE', '/cart');

  for (const s of ['preparing', 'ready', 'completed']) assert.equal((await A('POST', `/admin/orders/${o.id}/status`, { status: s })).s, 200);
  assert.equal((await C('POST', `/orders/${o.id}/cancel`)).error, 'too_late');
  const item = (await C('GET', '/orders/' + o.id)).items[0].id, ret = q => C('POST', '/tickets', { type: 'return', order_id: o.id, item_id: item, qty: q, reason: 'unused', description: 'x' });
  const r = await ret(2); assert.equal(r.status, 'approved'); assert.equal((await ret(4)).error, 'already_returned');
  for (const s of ['received', 'credited']) assert.equal((await A('POST', `/admin/tickets/${r.id}/status`, { status: s })).s, 200);
  assert.equal((await C('GET', '/account')).balance, 42480 - 16992);
  assert.equal((await C('GET', '/products/1')).stock, 7);

  const q = await C('POST', '/tickets', { type: 'quote', subject: 'Custom core', qty: 2, description: 'x' });
  assert.equal((await C('POST', `/tickets/${q.id}/accept`, { method: 'pickup', branch: 'azor', payment: 'credit' })).error, 'bad_status');
  await A('POST', `/admin/tickets/${q.id}/price`, { price: 10000 });
  const acc = await C('POST', `/tickets/${q.id}/accept`, { method: 'pickup', branch: 'azor', payment: 'credit' });
  assert.equal((await C('GET', '/orders/' + acc.order)).total, 23600);
  await C('POST', `/orders/${acc.order}/cancel`);
  assert.equal((await C('GET', '/account')).balance, 42480 - 16992);
});

test('spending cap, credit limit, keys and access', async () => {
  const C = client(), B = client(), V = client();
  await C('POST', '/login', { email: 'c1@x.co', password: 'password1' });
  await C('POST', '/team', { name: 'B', email: 'b@x.co', role: 'buyer', order_limit: 5000, password: 'password1' });
  await C('POST', '/team', { name: 'V', email: 'v@x.co', role: 'viewer', password: 'password1' });
  await B('POST', '/login', { email: 'b@x.co', password: 'password1' }); await V('POST', '/login', { email: 'v@x.co', password: 'password1' });
  assert.equal((await V('GET', '/cart')).s, 403); assert.equal((await B('GET', '/team')).s, 403);
  const before = (await C('GET', '/account')).balance;
  await B('POST', '/cart', { id: 1, qty: 1 });
  const o = await B('POST', '/checkout', { method: 'pickup', branch: 'azor', payment: 'credit' });
  assert.equal((await C('GET', '/orders/' + o.id)).status, 'awaiting_approval'); assert.equal((await C('GET', '/account')).balance, before);
  assert.equal((await B('POST', `/orders/${o.id}/approve`)).s, 403);
  assert.equal((await C('POST', `/orders/${o.id}/approve`)).s, 200); assert.equal((await C('GET', '/account')).balance, before + 9440);
  const A = client(); await A('POST', '/login', { email: 'a@x.co', password: 'admin-pass-1' });
  await A('PATCH', '/admin/companies/1', { credit_limit: 0 });
  await C('POST', '/cart', { id: 1, qty: 1 });
  const stock = (await C('GET', '/products/1')).stock;
  assert.equal((await C('POST', '/checkout', { method: 'pickup', branch: 'azor', payment: 'credit' })).error, 'credit_exceeded');
  assert.equal((await C('GET', '/products/1')).stock, stock, 'a refused order reserves nothing');
  await A('PUT', '/admin/settings', { bank_details: 'Bank' });
  const tr = await C('POST', '/checkout', { method: 'pickup', branch: 'azor', payment: 'transfer' }), bal = (await C('GET', '/account')).balance;
  assert.equal((await A('POST', `/admin/orders/${tr.id}/paid`, { ref: 'X' })).s, 200); assert.equal((await C('GET', '/account')).balance, bal);
  const K = client((await C('POST', '/keys', { name: 'erp' })).key);
  assert.equal((await K('GET', '/price-list')).list.length, 2); assert.equal((await K('GET', '/team')).s, 403);
  assert.equal((await client('bad')('GET', '/me')).s, 401);
  assert.equal((await fetch(base + '/api/logout', { method: 'POST', body: 'x' })).status, 415);
  const link = (await A('POST', '/admin/users/2/reset-link')).link, P = client(), body = { token: link.split('/').pop(), password: 'newpassword' };
  assert.equal((await P('POST', '/reset', body)).s, 200); assert.equal((await P('POST', '/reset', body)).error, 'bad_token'); assert.equal((await C('GET', '/orders')).s, 401);
});

test('original vehicle endpoint is unchanged', async () => {
  const r = await fetch(base + '/vehicle/12345678'), j = await r.json();
  assert.equal(r.headers.get('access-control-allow-origin'), '*'); assert.equal(j.data.make, 'טויוטה יפן'); assert.equal(j.data.vin, 'SECRETVIN');
  assert.equal((await fetch(base + '/vehicle/1')).status, 400);
});

test('a part with unpublished stock can be ordered; catalogue seed is valid', async () => {
  const A = client(), C = client();
  await A('POST', '/login', { email: 'a@x.co', password: 'admin-pass-1' }); await C('POST', '/login', { email: 'c2@x.co', password: 'password1' });
  const p = await A('POST', '/admin/products', { sku: 'N1', category: 'fan', name_he: 'מאוורר', price: 1000, stock: '' });
  await C('POST', '/cart', { id: p.id, qty: 3 });
  assert.equal((await C('POST', '/checkout', { method: 'pickup', branch: 'azor', payment: 'credit' })).s, 200);
  assert.equal((await C('GET', '/products/' + p.id)).stock, null);
  const { CATEGORIES } = require('../src/catalog'), seed = require('../seed/catalog.json');
  assert.equal(new Set(seed.map(x => x.sku)).size, seed.length);
  for (const x of seed) { assert.ok(CATEGORIES.includes(x.category) && x.name_he); assert.ok(x.price === null || (Number.isInteger(x.price) && x.price > 0)); }
});
