// Local demonstration: the real catalogue in a separate database, with made-up accounts and orders.
const path = require('path'), fs = require('fs');
const file = process.env.DEMO_DB || path.join(__dirname, '..', 'data', 'demo.db');
for (const s of ['', '-wal', '-shm']) fs.rmSync(file + s, { force: true });
process.env.DB_FILE = file;
const { insert, update, setSetting, now, tx, get } = require('./db');
const { hashPass } = require('./auth');
const { seedCatalog } = require('./seed');
const O = require('./orders');

async function seed() {
  seedCatalog();
  const pass = await hashPass('demo-1234');
  tx(() => {
    setSetting('demo', true); setSetting('bank_details', 'הדגמה בלבד — אין כאן חשבון בנק אמיתי');
    insert('users', { email: 'admin@demo.test', name: 'צוות בשן (הדגמה)', role: 'admin', pass, created_at: now() });
    const cid = insert('companies', { name: 'מוסך לדוגמה', tax_id: '000000018', kind: 'garage', phone: '03-5550100', city: 'חיפה', street: 'רחוב לדוגמה 1', status: 'approved', discount: 10, credit_limit: 2500000, terms_days: 60, created_at: now() });
    const dest = { label: 'מוסך לדוגמה', contact: 'ישראל', phone: '03-5550100', city: 'חיפה', street: 'רחוב לדוגמה 1' };
    insert('addresses', { company_id: cid, ...dest });
    const uid = insert('users', { company_id: cid, email: 'garage@demo.test', name: 'ישראל ישראלי', phone: '03-5550100', role: 'owner', pass, created_at: now() });
    insert('users', { company_id: cid, email: 'buyer@demo.test', name: 'דנה רוכשת', role: 'buyer', order_limit: 100000, pass, created_at: now() });
    const company = get('SELECT * FROM companies WHERE id=?', cid), user = get('SELECT * FROM users WHERE id=?', uid);
    const part = (c, n) => get('SELECT * FROM products WHERE category=? AND price IS NOT NULL ORDER BY id LIMIT 1 OFFSET ?', c, n);
    for (const [items, st] of [[[['evaporator', 3, 2], ['valve', 1, 1]], ['preparing', 'shipped', 'completed']], [[['compressor', 8, 1]], ['preparing', 'shipped']], [[['fan', 5, 1]], []]]) {
      const id = O.place({ company, user, items: items.map(([c, n, qty]) => ({ product: part(c, n), qty })), method: 'delivery', destination: dest, payment: 'credit' });
      for (const s of st) { update('orders', id, { status: s }); O.event(id, s, 'צוות בשן (הדגמה)'); }
    }
  });
}
if (require.main === module) seed().then(() => require('../index').start()).then(() => console.log('Demo logins (password demo-1234): garage@demo.test · buyer@demo.test · admin@demo.test'));
