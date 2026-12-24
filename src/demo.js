// Local demonstration: a separate database with sample parts, prices and accounts. Nothing here is real Bashan data.
const path = require('path'), fs = require('fs');
const file = process.env.DEMO_DB || path.join(__dirname, '..', 'data', 'demo.db');
for (const s of ['', '-wal', '-shm']) fs.rmSync(file + s, { force: true });
process.env.DB_FILE = file;
const { insert, setSetting, now, tx, get } = require('./db');
const { hashPass } = require('./auth');
const O = require('./orders');

const N = {
  radiator: ['مبرّد محرك', 'רדיאטור מנוע', 'Engine radiator'], fan: ['مروحة تبريد', 'מאוורר קירור', 'Cooling fan'], oilcooler: ['مبرّد زيت', 'מצנן שמן', 'Oil cooler'],
  auxcooler: ['مبرّد مساعد', 'מצנן עזר', 'Auxiliary cooler'], intercooler: ['مبرّد هواء (إنتركولر)', 'אינטרקולר', 'Intercooler'], condenser: ['مكثّف مكيّف', 'מעבה מזגן', 'A/C condenser'],
  evaporator: ['مبخّر مكيّف', 'מאייד מזגן', 'A/C evaporator'], heater: ['مبرّد تدفئة', 'רדיאטור חימום', 'Heater core'], compressor: ['كمبروسر مكيّف', 'מדחס מזגן', 'A/C compressor'],
  valve: ['صمّام تمدد', 'שסתום התפשטות', 'Expansion valve'], turbo: ['توربو', 'טורבו', 'Turbocharger'],
};
const CARS = [['Toyota', 'Corolla', 2013, 2018], ['Hyundai', 'i20', 2015, 2020], ['Kia', 'Picanto', 2017, 2023], ['Mazda', '3', 2014, 2018], ['Skoda', 'Octavia', 2013, 2020], ['Isuzu', 'D-Max', 2012, 2019]];
const BASE = { radiator: 52000, fan: 38000, oilcooler: 29000, auxcooler: 34000, intercooler: 61000, condenser: 45000, evaporator: 41000, heater: 26000, compressor: 98000, valve: 9000, turbo: 210000 };

async function seed() {
  const pass = await hashPass('demo-1234');
  tx(() => {
    setSetting('demo', true); setSetting('bank_details', 'DEMO — no real bank account'); setSetting('shipping', 4500); setSetting('free_shipping_from', 150000);
    let i = 0;
    for (const [c, names] of Object.entries(N)) CARS.forEach((car, k) => {
      if (k > 2 && i % 3 === 0) { i++; return; }
      const refurb = c === 'turbo' && k % 2 === 1, id = insert('products', {
        sku: `DEMO-${1001 + i}`, category: c, name_ar: `${names[0]} ${car[0]} ${car[1]}`, name_he: `${names[1]} ${car[0]} ${car[1]}`, name_en: `${names[2]} ${car[0]} ${car[1]}`,
        brand: ['Sample A', 'Sample B'][i % 2], oem: `OEM-${70000 + i * 37}`, condition: refurb ? 'refurb' : 'new', price: i % 17 === 16 ? null : Math.round(BASE[c] * (1 + k * 0.08) / 100) * 100, stock: (i * 7 + 12) % 23, breaks: JSON.stringify([{ qty: 5, pct: 5 }, { qty: 20, pct: 9 }]),
      });
      insert('fitments', { product_id: id, make: car[0], model: car[1], year_from: car[2], year_to: car[3] }); i++;
    });
    insert('users', { email: 'admin@demo.test', name: 'Bashan demo', role: 'admin', pass, lang: 'ar', created_at: now() });
    const cid = insert('companies', { name: 'Demo Garage', tax_id: '000000018', kind: 'garage', phone: '03-5550100', city: 'Haifa', street: 'Demo 1', status: 'approved', discount: 12, credit_limit: 2500000, terms_days: 30, created_at: now() });
    insert('addresses', { company_id: cid, label: 'Demo Garage', contact: 'Demo', phone: '03-5550100', city: 'Haifa', street: 'Demo 1' });
    const uid = insert('users', { company_id: cid, email: 'garage@demo.test', name: 'Demo Owner', phone: '03-5550100', role: 'owner', pass, lang: 'ar', created_at: now() });
    insert('users', { company_id: cid, email: 'buyer@demo.test', name: 'Demo Buyer', role: 'buyer', order_limit: 100000, pass, lang: 'ar', created_at: now() });
    const company = get('SELECT * FROM companies WHERE id=?', cid), user = get('SELECT * FROM users WHERE id=?', uid);
    const p = n => get('SELECT * FROM products WHERE stock>5 AND price IS NOT NULL ORDER BY id LIMIT 1 OFFSET ?', n);
    for (const [items, st] of [[[[0, 2], [3, 1]], ['preparing', 'shipped', 'completed']], [[[5, 1]], ['preparing', 'shipped']], [[[7, 3]], []]]) {
      const id = O.place({ company, user, items: items.map(([n, qty]) => ({ product: p(n), qty })), method: 'delivery', destination: { label: 'Demo Garage', city: 'Haifa', street: 'Demo 1' }, payment: 'credit' });
      for (const s of st) { require('./db').update('orders', id, { status: s }); O.event(id, s, 'Bashan demo'); }
    }
  });
}
module.exports = { seed };
if (require.main === module) seed().then(() => require('../index').start()).then(() => console.log('Demo logins (password demo-1234): garage@demo.test · buyer@demo.test · admin@demo.test'));
