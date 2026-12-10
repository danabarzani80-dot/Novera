import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// Runs inside the Novera POS service: its own database file on the same persistent disk.
// Read when first used, so the POS server can point it at its own data folder before the first request.
export const dataDir = () => process.env.SARDAM_DATA_DIR || process.env.PHARMACY_DATA_DIR || path.resolve(here, '../../data');
const dbFile = () => process.env.SARDAM_DB || path.join(dataDir(), 'sardam.db');
export type DB = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, position TEXT, phone TEXT,
  salary INTEGER NOT NULL DEFAULT 0, start_date TEXT, notes TEXT, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','receptionist','employee')),
  staff_id INTEGER REFERENCES staff(id), lang TEXT NOT NULL DEFAULT 'en', active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT, gender TEXT, birth_date TEXT,
  notes TEXT, preferences TEXT, service_ids TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT, unit TEXT NOT NULL DEFAULT 'pcs',
  cost INTEGER NOT NULL DEFAULT 0, price INTEGER NOT NULL DEFAULT 0, stock REAL NOT NULL DEFAULT 0,
  reorder_level REAL NOT NULL DEFAULT 0, expiry_date TEXT, sellable INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT, price INTEGER NOT NULL DEFAULT 0,
  duration_min INTEGER, description TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
-- Products a service uses up each time it is done (e.g. 1 ml gel, 1 pair of gloves).
CREATE TABLE IF NOT EXISTS service_products (
  service_id INTEGER NOT NULL REFERENCES services(id), product_id INTEGER NOT NULL REFERENCES products(id),
  qty REAL NOT NULL, PRIMARY KEY (service_id, product_id)
);
CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER REFERENCES suppliers(id), invoice_no TEXT,
  date TEXT NOT NULL, total INTEGER NOT NULL, note TEXT, status TEXT NOT NULL DEFAULT 'ok',
  user_id INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS purchase_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, purchase_id INTEGER NOT NULL REFERENCES purchases(id),
  product_id INTEGER NOT NULL REFERENCES products(id), qty REAL NOT NULL, cost INTEGER NOT NULL, expiry_date TEXT
);
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT NOT NULL UNIQUE, customer_id INTEGER REFERENCES customers(id),
  date TEXT NOT NULL, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL,
  cost INTEGER NOT NULL DEFAULT 0, note TEXT, status TEXT NOT NULL DEFAULT 'completed',
  void_reason TEXT, void_by INTEGER, void_at TEXT, user_id INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sale_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL REFERENCES sales(id),
  kind TEXT NOT NULL CHECK (kind IN ('service','product')), ref_id INTEGER NOT NULL, name TEXT NOT NULL,
  qty REAL NOT NULL, price INTEGER NOT NULL, total INTEGER NOT NULL, cost INTEGER NOT NULL DEFAULT 0,
  staff_id INTEGER REFERENCES staff(id)
);
-- Every dinar received: at the time of sale or later against the customer's balance.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER REFERENCES customers(id), sale_id INTEGER REFERENCES sales(id),
  amount INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'cash', date TEXT NOT NULL, note TEXT,
  status TEXT NOT NULL DEFAULT 'ok', void_reason TEXT, void_by INTEGER, void_at TEXT,
  user_id INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL,
  description TEXT, staff_id INTEGER REFERENCES staff(id), method TEXT NOT NULL DEFAULT 'cash',
  status TEXT NOT NULL DEFAULT 'ok', void_reason TEXT, void_by INTEGER, void_at TEXT,
  user_id INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id), qty REAL NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('purchase','sale','service','adjust','void','opening')),
  ref TEXT, unit_cost INTEGER NOT NULL DEFAULT 0, note TEXT, user_id INTEGER NOT NULL, created_at TEXT NOT NULL
);
-- Append-only history of every change. Triggers below make it impossible to edit or delete.
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, user_id INTEGER, user_name TEXT, role TEXT,
  action TEXT NOT NULL, entity TEXT, entity_id INTEGER, details TEXT
);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is read-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is read-only'); END;
-- Money records are never deleted (they are voided with a reason instead).
CREATE TRIGGER IF NOT EXISTS sales_no_delete BEFORE DELETE ON sales BEGIN SELECT RAISE(ABORT, 'sales cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS payments_no_delete BEFORE DELETE ON payments BEGIN SELECT RAISE(ABORT, 'payments cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS expenses_no_delete BEFORE DELETE ON expenses BEGIN SELECT RAISE(ABORT, 'expenses cannot be deleted'); END;
CREATE INDEX IF NOT EXISTS ix_sales_date ON sales(date);
CREATE INDEX IF NOT EXISTS ix_pay_date ON payments(date);
CREATE INDEX IF NOT EXISTS ix_exp_date ON expenses(date);
CREATE INDEX IF NOT EXISTS ix_items_sale ON sale_items(sale_id);
-- Next-visit reminders: made from a sale, sent by staff with one tap on WhatsApp.
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL REFERENCES customers(id), sale_id INTEGER REFERENCES sales(id),
  due_date TEXT NOT NULL, days INTEGER NOT NULL, services TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','done','skipped','cancelled')),
  note TEXT, sent_at TEXT, sent_by INTEGER, closed_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_rem_due ON reminders(status, due_date);
`;

export function openDatabase(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  // Added later: the services a customer comes for (JSON array of service ids).
  if (!(db.prepare('PRAGMA table_info(customers)').all() as any[]).some((c) => c.name === 'service_ids')) db.exec('ALTER TABLE customers ADD COLUMN service_ids TEXT');
  const defaults: Record<string, string> = {
    business_name: 'Juwankarya Sardam', currency: 'IQD', note_step: '250',
    expense_categories: JSON.stringify(['Salaries', 'Rent', 'Electricity & generator', 'Supplies', 'Equipment', 'Marketing', 'Maintenance', 'Other']),
    service_categories: JSON.stringify(['Laser', 'Facial', 'Skin', 'Injectables', 'Hair removal', 'Hair care', 'Nails', 'Packages']),
    payment_methods: JSON.stringify(['cash', 'card', 'transfer']),
    reminder_days: '20',
    reminder_message: 'سلاڤ {name} 🌸\nئەڤە {business}ە. دەمێ سەرەدانا تە یا داهاتی یا ({service}) هات.\nبۆ دانانا دەمی پەیوەندیێ ب مە بکە. سوپاس!',
  };
  const ins = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaults)) ins.run(k, v);
  freshStart(db);
  return db;
}

/** One-time clean start before going live (asked for by the owner on 10 Dec 2026): removes the test customers,
 *  sales, payments, reminders, expenses, purchases, stock movements and test audit entries. Keeps accounts, staff,
 *  services and settings. Runs once; a flag in settings stops it from ever running again. */
const FRESH_FLAG = 'fresh_start_2026_12_10';
export function freshStart(db: DB) {
  if (db.prepare('SELECT 1 FROM settings WHERE key=?').get(FRESH_FLAG)) return;
  const tables = ['reminders', 'payments', 'sale_items', 'sales', 'stock_moves', 'purchase_items', 'purchases', 'expenses', 'customers', 'audit_log'];
  db.transaction(() => {
    const counts: Record<string, number> = {};
    for (const t of tables) counts[t] = (db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as any).n;
    for (const t of ['audit_no_delete', 'sales_no_delete', 'payments_no_delete', 'expenses_no_delete']) db.exec(`DROP TRIGGER IF EXISTS ${t}`);
    for (const t of tables) db.exec(`DELETE FROM ${t}`);
    db.prepare(`DELETE FROM sqlite_sequence WHERE name IN (${tables.map(() => '?').join(',')})`).run(...tables);
    db.prepare('UPDATE products SET stock = 0').run();
    db.exec(SCHEMA); // puts the protection triggers back
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(FRESH_FLAG, new Date().toISOString());
    db.prepare("INSERT INTO audit_log (ts,user_id,user_name,role,action,entity,entity_id,details) VALUES (?,NULL,'System',NULL,'FRESH_START',NULL,NULL,?)")
      .run(new Date().toISOString(), JSON.stringify({ removed: counts, kept: 'users, staff, services, settings' }));
  })();
}

let current: DB | null = null;
export const getDb = () => (current ??= openDatabase(dbFile()));
export const setDb = (db: DB) => { current = db; };
