const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

const file = process.env.DB_FILE || path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'portal.db');
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new DatabaseSync(file);

// products.stock NULL means the level is not published: orderable, and Bashan confirms availability.
// All money columns are integers in agorot (1/100 ILS), before VAT unless named "total".
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS companies(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, tax_id TEXT NOT NULL UNIQUE, kind TEXT, phone TEXT, city TEXT, street TEXT,
  status TEXT NOT NULL DEFAULT 'pending', discount REAL NOT NULL DEFAULT 0, credit_limit INTEGER NOT NULL DEFAULT 0,
  terms_days INTEGER NOT NULL DEFAULT 30, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, company_id INTEGER REFERENCES companies(id), email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  phone TEXT, pass TEXT NOT NULL, role TEXT NOT NULL, order_limit INTEGER, active INTEGER NOT NULL DEFAULT 1,
  lang TEXT NOT NULL DEFAULT 'he', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resets(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS api_keys(id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), user_id INTEGER NOT NULL REFERENCES users(id), name TEXT, hash TEXT NOT NULL UNIQUE, last4 TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS addresses(id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), label TEXT, contact TEXT, phone TEXT, city TEXT NOT NULL, street TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS vehicles(id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), plate TEXT NOT NULL, make TEXT, model TEXT, year INTEGER, note TEXT, UNIQUE(company_id, plate));
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, category TEXT NOT NULL, name_ar TEXT, name_he TEXT, name_en TEXT,
  brand TEXT, oem TEXT, condition TEXT NOT NULL DEFAULT 'new', price INTEGER, stock INTEGER,
  specs TEXT, image TEXT, breaks TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS fitments(id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, make TEXT NOT NULL, model TEXT NOT NULL, year_from INTEGER, year_to INTEGER);
CREATE INDEX IF NOT EXISTS fit_make ON fitments(make, model);
CREATE TABLE IF NOT EXISTS cart(user_id INTEGER NOT NULL REFERENCES users(id), product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, PRIMARY KEY(user_id, product_id));
CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), name TEXT NOT NULL, items TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS alerts(user_id INTEGER NOT NULL REFERENCES users(id), product_id INTEGER NOT NULL REFERENCES products(id), PRIMARY KEY(user_id, product_id));
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), user_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL, method TEXT NOT NULL, destination TEXT NOT NULL, payment TEXT NOT NULL, po TEXT, notes TEXT, tracking TEXT,
  subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL, vat INTEGER NOT NULL, total INTEGER NOT NULL, ticket_id INTEGER, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ord_co ON orders(company_id, id);
CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER REFERENCES products(id), sku TEXT, name_ar TEXT, name_he TEXT, name_en TEXT, qty INTEGER NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_events(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), status TEXT NOT NULL, by_name TEXT, note TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), kind TEXT NOT NULL, amount INTEGER NOT NULL, ref TEXT, due_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tickets(
  id INTEGER PRIMARY KEY, type TEXT NOT NULL, company_id INTEGER NOT NULL REFERENCES companies(id), user_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'open', subject TEXT NOT NULL, details TEXT NOT NULL DEFAULT '{}', price INTEGER, valid_until TEXT, order_id INTEGER REFERENCES orders(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id), staff INTEGER NOT NULL, by_name TEXT, body TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS photos(id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id), mime TEXT NOT NULL, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL, ref TEXT, status TEXT, link TEXT, seen INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL);
`);

const cache = new Map();
const stmt = sql => { let s = cache.get(sql); if (!s) cache.set(sql, s = db.prepare(sql)); return s; };
const all = (sql, ...p) => stmt(sql).all(...p);
const get = (sql, ...p) => stmt(sql).get(...p);
const run = (sql, ...p) => stmt(sql).run(...p);
function insert(table, row) {
  const k = Object.keys(row);
  return Number(run(`INSERT INTO ${table}(${k}) VALUES(${k.map(() => '?')})`, ...k.map(x => row[x] ?? null)).lastInsertRowid);
}
function update(table, id, row) {
  const k = Object.keys(row);
  if (k.length) run(`UPDATE ${table} SET ${k.map(x => x + '=?')} WHERE id=?`, ...k.map(x => row[x] ?? null), id);
}
// Handlers are synchronous, so a transaction never interleaves with another request.
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const DEFAULTS = { vat: 18, shipping: 0, free_shipping_from: 0, min_order: 0, return_days: 10, bank_details: '', demo: false };
function settings() {
  const s = { ...DEFAULTS };
  for (const r of all('SELECT * FROM settings')) s[r.key] = JSON.parse(r.value);
  return s;
}
const setSetting = (k, v) => run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(v));

module.exports = { db, all, get, run, insert, update, tx, settings, setSetting, DEFAULTS, now: () => new Date().toISOString() };
