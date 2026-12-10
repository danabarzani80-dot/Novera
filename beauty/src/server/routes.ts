import express, { type NextFunction, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataDir, getDb } from './db';
import * as core from './core';
import { BizError, audit, can, int, nowIso, today, type Actor, type Perm, type Role } from './core';

// Own property name so it never clashes with the POS's own signed-in user when both run in one server.
declare module 'express-serve-static-core' { interface Request { sardam?: Actor & { username: string; lang: string } } }

const ROLES: Role[] = ['owner', 'manager', 'receptionist', 'employee'];
/** Mounted inside the Novera POS at /beauty: own cookie, own secret file, own database. */
export const BASE = '/beauty';
const COOKIE = 'sardam_token';
function secret(): string {
  if (process.env.SARDAM_SECRET) return process.env.SARDAM_SECRET;
  const f = path.join(dataDir(), '.sardam-secret');
  fs.mkdirSync(dataDir(), { recursive: true });
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(f, 'utf8');
}
const wrap = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
  try { const r = fn(req, res); if (r !== undefined && !res.headersSent) res.json(r); } catch (e) { next(e); }
};
const db = () => getDb();
const me = (req: Request) => req.sardam!;
const need = (...perms: Perm[]) => (req: Request, _res: Response, next: NextFunction) =>
  perms.some((p) => can(me(req).role, p)) ? next() : next(new BizError('You do not have permission for this.', 'FORBIDDEN', 403));
const setting = (k: string) => (db().prepare('SELECT value FROM settings WHERE key=?').get(k) as any)?.value;
const json = (k: string) => { try { return JSON.parse(setting(k)); } catch { return []; } };

function needAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE];
    if (!token) throw new BizError('Please sign in.', 'UNAUTHENTICATED', 401);
    const p = jwt.verify(token, secret()) as { id: number; app?: string };
    if (p.app !== 'sardam') throw new BizError('Please sign in.', 'UNAUTHENTICATED', 401);
    const u = db().prepare('SELECT id,name,username,role,staff_id,lang FROM users WHERE id=? AND active=1').get(p.id) as any;
    if (!u) throw new BizError('Please sign in.', 'UNAUTHENTICATED', 401);
    req.sardam = u; next();
  } catch (e) { next(e instanceof BizError ? e : new BizError('Please sign in.', 'UNAUTHENTICATED', 401)); }
}
function issue(res: Response, id: number) {
  res.cookie(COOKIE, jwt.sign({ id, app: 'sardam' }, secret(), { expiresIn: '12h' }), { httpOnly: true, sameSite: 'strict', path: BASE, secure: process.env.NODE_ENV === 'production', maxAge: 12 * 3600 * 1000 });
}
const validPassword = (p: unknown) => typeof p === 'string' && p.length >= 8;

// Simple brute-force guard on sign-in.
const fails = new Map<string, { n: number; until: number }>();

/** Optional check supplied by the host server: true when the request carries a signed-in Novera POS admin. */
export type RouterOptions = { posAdmin?: (req: Request) => { id: number; name: string } | null };

export function createRouter(opts: RouterOptions = {}) {
  const r = express.Router();
  const posAdmin = (req: Request) => { try { return opts.posAdmin?.(req) ?? null; } catch { return null; } };

  // ───── Auth (no demo accounts: the owner account is created on first run) ─────
  r.get('/auth/status', wrap(() => ({ needsSetup: (db().prepare('SELECT COUNT(*) c FROM users').get() as any).c === 0, name: setting('business_name') })));
  r.post('/auth/setup', wrap((req, res) => {
    if ((db().prepare('SELECT COUNT(*) c FROM users').get() as any).c > 0) throw new BizError('Setup is already done.', 'FORBIDDEN', 403);
    const { name, username, password } = req.body ?? {};
    if (!String(name ?? '').trim() || !/^[a-z0-9._-]{3,30}$/i.test(String(username ?? ''))) throw new BizError('Enter your name and a username (3–30 letters or numbers).');
    if (!validPassword(password)) throw new BizError('Password must be at least 8 characters.');
    const id = Number(db().prepare("INSERT INTO users (name,username,password_hash,role,created_at) VALUES (?,?,?,'owner',?)")
      .run(String(name).trim(), String(username).toLowerCase(), bcrypt.hashSync(password, 10), nowIso()).lastInsertRowid);
    audit(db(), { id, name: String(name).trim(), role: 'owner' }, 'SETUP_OWNER', 'user', id, { username });
    issue(res, id); return { ok: true };
  }));
  r.post('/auth/login', wrap((req, res) => {
    const username = String(req.body?.username ?? '').toLowerCase();
    const key = username + '|' + req.ip;
    const f = fails.get(key);
    if (f && f.until > Date.now()) throw new BizError('Too many wrong attempts. Try again in a few minutes.', 'LOCKED', 429);
    const u = db().prepare('SELECT * FROM users WHERE username=? AND active=1').get(username) as any;
    if (!u || !bcrypt.compareSync(String(req.body?.password ?? ''), u.password_hash)) {
      const n = (f?.n ?? 0) + 1; fails.set(key, { n, until: n >= 5 ? Date.now() + 5 * 60000 : 0 });
      audit(db(), null, 'LOGIN_FAILED', 'user', u?.id ?? null, { username });
      throw new BizError('Wrong username or password.', 'BAD_LOGIN', 401);
    }
    fails.delete(key); issue(res, u.id);
    audit(db(), { id: u.id, name: u.name, role: u.role }, 'LOGIN', 'user', u.id, null);
    return { ok: true };
  }));
  // Forgotten password: only a signed-in Novera POS admin (the business owner) can set a new one. Audited.
  r.get('/auth/recover', wrap((req) => {
    const a = posAdmin(req);
    if (!a) return { allowed: false };
    return { allowed: true, by: a.name, users: db().prepare("SELECT username,name,role FROM users WHERE active=1 ORDER BY role='owner' DESC, name").all() };
  }));
  r.post('/auth/recover', wrap((req) => {
    const a = posAdmin(req);
    if (!a) throw new BizError('Sign in to the Novera POS as the admin first.', 'FORBIDDEN', 403);
    const username = String(req.body?.username ?? '').toLowerCase();
    const u = db().prepare('SELECT id,name,role FROM users WHERE username=? AND active=1').get(username) as any;
    if (!u) throw new BizError('No active account with that username.', 'NOT_FOUND', 404);
    if (!validPassword(req.body?.password)) throw new BizError('New password must be at least 8 characters.');
    db().prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(req.body.password, 10), u.id);
    for (const k of [...fails.keys()]) if (k.startsWith(username + '|')) fails.delete(k);
    audit(db(), null, 'PASSWORD_RECOVER', 'user', u.id, { username, by_pos_admin: a.name, by_pos_admin_id: a.id });
    return { ok: true };
  }));
  r.post('/auth/logout', wrap((_req, res) => { res.clearCookie(COOKIE, { path: BASE }); return { ok: true }; }));

  r.use(needAuth);
  r.get('/auth/me', wrap((req) => ({ user: me(req), perms: core.permsOf(me(req).role), business_name: setting('business_name'),
    settings: { note_step: int(setting('note_step')), expense_categories: json('expense_categories'), service_categories: json('service_categories'), payment_methods: json('payment_methods'),
      reminder_days: int(setting('reminder_days') ?? 20), reminder_message: setting('reminder_message') ?? '', reminder_sender: setting('reminder_sender') ?? '' } })));
  r.put('/auth/lang', wrap((req) => { db().prepare('UPDATE users SET lang=? WHERE id=?').run(['en', 'ku', 'ar'].includes(req.body?.lang) ? req.body.lang : 'en', me(req).id); return { ok: true }; }));
  r.put('/auth/password', wrap((req) => {
    const u = db().prepare('SELECT * FROM users WHERE id=?').get(me(req).id) as any;
    if (!bcrypt.compareSync(String(req.body?.current ?? ''), u.password_hash)) throw new BizError('Current password is wrong.');
    if (!validPassword(req.body?.next)) throw new BizError('New password must be at least 8 characters.');
    db().prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(req.body.next, 10), u.id);
    audit(db(), me(req), 'PASSWORD_CHANGE', 'user', u.id, null); return { ok: true };
  }));

  // ───── Dashboard ─────
  r.get('/dashboard', need('dashboard'), wrap(() => core.dashboard(db())));

  // ───── Customers ─────
  r.get('/customers', need('customers', 'sales'), wrap((req) => {
    const q = `%${String(req.query.q ?? '').trim()}%`;
    return db().prepare(`SELECT c.*,
        (SELECT COALESCE(SUM(total),0) FROM sales WHERE customer_id=c.id AND status='completed') spent,
        (SELECT COUNT(*) FROM sales WHERE customer_id=c.id AND status='completed') visits,
        (SELECT MAX(date) FROM sales WHERE customer_id=c.id AND status='completed') last_visit,
        (SELECT COALESCE(SUM(amount),0) FROM payments WHERE customer_id=c.id AND status='ok') paid
      FROM customers c WHERE c.active=1 AND (c.name LIKE ? OR IFNULL(c.phone,'') LIKE ?) ORDER BY c.id DESC LIMIT 300`).all(q, q)
      .map((c: any) => ({ ...c, balance: c.spent - c.paid }));
  }));
  r.get('/customers/:id', need('customers'), wrap((req) => {
    const c = db().prepare('SELECT * FROM customers WHERE id=?').get(req.params.id) as any;
    if (!c) throw new BizError('Customer not found.', 'NOT_FOUND', 404);
    const sales = db().prepare(`SELECT s.*, (SELECT GROUP_CONCAT(name, ', ') FROM sale_items WHERE sale_id=s.id) items FROM sales s WHERE customer_id=? ORDER BY id DESC`).all(c.id);
    const payments = db().prepare('SELECT p.*, u.name user_name FROM payments p LEFT JOIN users u ON u.id=p.user_id WHERE customer_id=? ORDER BY id DESC').all(c.id);
    const service_names = Object.fromEntries((db().prepare('SELECT id,name FROM services').all() as any[]).map((x) => [x.id, x.name]));
    return { ...c, balance: core.customerBalance(db(), c.id), sales, payments, service_names };
  }));
  r.post('/customers', need('customers', 'sales'), wrap((req) => core.saveCustomer(db(), me(req), req.body)));
  r.put('/customers/:id', need('records.edit'), wrap((req) => core.saveCustomer(db(), me(req), { ...req.body, id: int(req.params.id) })));
  r.delete('/customers/:id', need('records.edit'), wrap((req) => core.removeCustomer(db(), me(req), int(req.params.id))));

  // ───── Next-visit reminders ─────
  r.get('/reminders', need('sales'), wrap((req) => ({ due_count: core.remindersDue(db()), items: core.listReminders(db(), String(req.query.scope ?? 'due')) })));
  r.post('/reminders/:id/sent', need('sales'), wrap((req) => core.markReminder(db(), me(req), int(req.params.id), 'sent')));
  r.post('/reminders/:id/skip', need('sales'), wrap((req) => core.markReminder(db(), me(req), int(req.params.id), 'skipped', req.body?.note)));

  // ───── Services ─────
  r.get('/services', need('services.view', 'sales'), wrap(() => db().prepare('SELECT * FROM services WHERE active=1 ORDER BY category, name').all()
    .map((s: any) => ({ ...s, uses: db().prepare('SELECT sp.product_id, sp.qty, p.name, p.unit, p.cost FROM service_products sp JOIN products p ON p.id=sp.product_id WHERE sp.service_id=?').all(s.id) }))));
  r.post('/services', need('services.edit'), wrap((req) => saveService(req)));
  r.put('/services/:id', need('records.edit'), wrap((req) => saveService(req, int(req.params.id))));
  r.delete('/services/:id', need('records.edit'), wrap((req) => {
    db().prepare('UPDATE services SET active=0 WHERE id=?').run(req.params.id);
    audit(db(), me(req), 'SERVICE_ARCHIVE', 'service', int(req.params.id), null); return { ok: true };
  }));
  function saveService(req: Request, id?: number) {
    const b = req.body ?? {};
    const name = String(b.name ?? '').trim();
    if (!name) throw new BizError('Service name is required.');
    const price = core.money(db(), b.price, 'Price');
    const f = [name, String(b.category ?? '').trim() || null, price, b.duration_min ? int(b.duration_min) : null, String(b.description ?? '').trim() || null];
    return db().transaction(() => {
      let sid = id;
      if (sid) {
        const before = db().prepare('SELECT * FROM services WHERE id=?').get(sid);
        if (!before) throw new BizError('Service not found.', 'NOT_FOUND', 404);
        db().prepare('UPDATE services SET name=?,category=?,price=?,duration_min=?,description=? WHERE id=?').run(...f, sid);
        audit(db(), me(req), 'SERVICE_UPDATE', 'service', sid, { before, after: f });
      } else {
        sid = Number(db().prepare('INSERT INTO services (name,category,price,duration_min,description,created_at) VALUES (?,?,?,?,?,?)').run(...f, nowIso()).lastInsertRowid);
        audit(db(), me(req), 'SERVICE_CREATE', 'service', sid, { name, price });
      }
      if (Array.isArray(b.uses)) {
        db().prepare('DELETE FROM service_products WHERE service_id=?').run(sid);
        for (const u of b.uses) if (int(u.product_id) && Number(u.qty) > 0)
          db().prepare('INSERT OR REPLACE INTO service_products (service_id,product_id,qty) VALUES (?,?,?)').run(sid, int(u.product_id), Number(u.qty));
      }
      return { id: sid };
    })();
  }

  // ───── Staff & users ─────
  r.get('/staff', need('staff', 'sales'), wrap((req) => {
    const full = can(me(req).role, 'staff');
    const { first, last } = core.monthBounds();
    return (db().prepare('SELECT * FROM staff WHERE active=1 ORDER BY name').all() as any[]).map((s) => full
      ? { ...s, month: core.staffPerformance(db(), s.id, first, last), user: db().prepare('SELECT id, username, role, active FROM users WHERE staff_id=?').get(s.id) ?? null }
      : { id: s.id, name: s.name, position: s.position });
  }));
  r.post('/staff', need('staff'), wrap((req) => saveStaff(req)));
  r.put('/staff/:id', need('records.edit'), wrap((req) => saveStaff(req, int(req.params.id))));
  r.delete('/staff/:id', need('records.edit'), wrap((req) => {
    db().prepare('UPDATE staff SET active=0 WHERE id=?').run(req.params.id);
    db().prepare('UPDATE users SET active=0 WHERE staff_id=?').run(req.params.id);
    audit(db(), me(req), 'STAFF_ARCHIVE', 'staff', int(req.params.id), null); return { ok: true };
  }));
  function saveStaff(req: Request, id?: number) {
    const b = req.body ?? {};
    const name = String(b.name ?? '').trim();
    if (!name) throw new BizError('Name is required.');
    const salary = core.money(db(), b.salary ?? 0, 'Salary');
    const f = [name, String(b.position ?? '').trim() || null, String(b.phone ?? '').trim() || null, salary, b.start_date || null, String(b.notes ?? '').trim() || null];
    if (id) {
      const before = db().prepare('SELECT * FROM staff WHERE id=?').get(id);
      if (!before) throw new BizError('Staff member not found.', 'NOT_FOUND', 404);
      db().prepare('UPDATE staff SET name=?,position=?,phone=?,salary=?,start_date=?,notes=? WHERE id=?').run(...f, id);
      audit(db(), me(req), 'STAFF_UPDATE', 'staff', id, { before, after: f });
      return { id };
    }
    const nid = Number(db().prepare('INSERT INTO staff (name,position,phone,salary,start_date,notes,created_at) VALUES (?,?,?,?,?,?,?)').run(...f, nowIso()).lastInsertRowid);
    audit(db(), me(req), 'STAFF_CREATE', 'staff', nid, { name, salary });
    return { id: nid };
  }
  r.post('/staff/pay-salaries', need('expenses'), wrap((req) => {
    // One salary expense per active staff member for the chosen month (skips anyone already paid that month).
    const month = /^\d{4}-\d{2}$/.test(String(req.body?.month)) ? String(req.body.month) : today().slice(0, 7);
    const date = core.dateOr(req.body?.date);
    const done: string[] = [];
    db().transaction(() => {
      for (const s of db().prepare('SELECT * FROM staff WHERE active=1 AND salary > 0').all() as any[]) {
        const paid = db().prepare("SELECT 1 FROM expenses WHERE staff_id=? AND category='Salaries' AND status='ok' AND description LIKE ?").get(s.id, `%${month}%`);
        if (paid) continue;
        core.addExpense(db(), me(req), { category: 'Salaries', amount: s.salary, staff_id: s.id, description: `Salary ${month} – ${s.name}`, date });
        done.push(s.name);
      }
    })();
    return { paid: done };
  }));
  r.get('/users', need('users'), wrap(() => db().prepare('SELECT u.id,u.name,u.username,u.role,u.staff_id,u.active,u.created_at,s.name staff_name FROM users u LEFT JOIN staff s ON s.id=u.staff_id ORDER BY u.id').all()));
  r.post('/users', need('users'), wrap((req) => {
    const { name, username, password, role, staff_id } = req.body ?? {};
    if (!String(name ?? '').trim() || !/^[a-z0-9._-]{3,30}$/i.test(String(username ?? ''))) throw new BizError('Enter a name and a username (3–30 letters or numbers).');
    if (!ROLES.includes(role)) throw new BizError('Choose a role.');
    if (!validPassword(password)) throw new BizError('Password must be at least 8 characters.');
    if (db().prepare('SELECT 1 FROM users WHERE username=?').get(String(username).toLowerCase())) throw new BizError('That username is taken.');
    const id = Number(db().prepare('INSERT INTO users (name,username,password_hash,role,staff_id,created_at) VALUES (?,?,?,?,?,?)')
      .run(String(name).trim(), String(username).toLowerCase(), bcrypt.hashSync(password, 10), role, staff_id ? int(staff_id) : null, nowIso()).lastInsertRowid);
    audit(db(), me(req), 'USER_CREATE', 'user', id, { username, role });
    return { id };
  }));
  r.put('/users/:id', need('users'), wrap((req) => {
    const id = int(req.params.id);
    const u = db().prepare('SELECT * FROM users WHERE id=?').get(id) as any;
    if (!u) throw new BizError('User not found.', 'NOT_FOUND', 404);
    const role = ROLES.includes(req.body?.role) ? req.body.role : u.role;
    const active = req.body?.active === undefined ? u.active : (req.body.active ? 1 : 0);
    if (u.role === 'owner' && (role !== 'owner' || !active)) {
      const owners = (db().prepare("SELECT COUNT(*) c FROM users WHERE role='owner' AND active=1").get() as any).c;
      if (owners <= 1) throw new BizError('Keep at least one active owner.');
    }
    db().prepare('UPDATE users SET role=?, active=?, staff_id=? WHERE id=?').run(role, active, req.body?.staff_id === undefined ? u.staff_id : (int(req.body.staff_id) || null), id);
    if (req.body?.password) {
      if (!validPassword(req.body.password)) throw new BizError('Password must be at least 8 characters.');
      db().prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(req.body.password, 10), id);
    }
    audit(db(), me(req), 'USER_UPDATE', 'user', id, { role, active, password_reset: !!req.body?.password });
    return { ok: true };
  }));

  // ───── Sales & payments ─────
  r.get('/sales', need('sales'), wrap((req) => {
    const from = core.dateOr(req.query.from, today()), to = core.dateOr(req.query.to, today());
    return db().prepare(`SELECT s.*, c.name customer, u.name user_name,
        (SELECT GROUP_CONCAT(name, ', ') FROM sale_items WHERE sale_id=s.id) items,
        (SELECT COALESCE(SUM(amount),0) FROM payments WHERE sale_id=s.id AND status='ok') paid
      FROM sales s LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN users u ON u.id=s.user_id
      WHERE s.date BETWEEN ? AND ? ORDER BY s.id DESC LIMIT 500`).all(from, to);
  }));
  r.get('/sales/:id', need('sales'), wrap((req) => {
    const s = db().prepare('SELECT s.*, c.name customer, u.name user_name FROM sales s LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN users u ON u.id=s.user_id WHERE s.id=?').get(req.params.id) as any;
    if (!s) throw new BizError('Sale not found.', 'NOT_FOUND', 404);
    s.items = db().prepare('SELECT i.*, st.name staff_name FROM sale_items i LEFT JOIN staff st ON st.id=i.staff_id WHERE sale_id=?').all(s.id);
    s.payments = db().prepare('SELECT * FROM payments WHERE sale_id=?').all(s.id);
    if (!can(me(req).role, 'sales.price')) s.items.forEach((i: any) => delete i.cost), delete s.cost;
    return s;
  }));
  r.post('/sales', need('sales'), wrap((req) => core.createSale(db(), me(req), req.body ?? {})));
  r.post('/sales/:id/void', need('sales.void'), wrap((req) => core.voidSale(db(), me(req), int(req.params.id), req.body?.reason)));
  r.get('/payments', need('payments'), wrap((req) => {
    const from = core.dateOr(req.query.from, today()), to = core.dateOr(req.query.to, today());
    return db().prepare(`SELECT p.*, c.name customer, s.number sale_number, u.name user_name FROM payments p LEFT JOIN customers c ON c.id=p.customer_id
      LEFT JOIN sales s ON s.id=p.sale_id LEFT JOIN users u ON u.id=p.user_id WHERE p.date BETWEEN ? AND ? ORDER BY p.id DESC LIMIT 500`).all(from, to);
  }));
  r.post('/payments', need('payments'), wrap((req) => core.addPayment(db(), me(req), req.body ?? {})));
  r.post('/payments/:id/void', need('payments.void'), wrap((req) => core.voidPayment(db(), me(req), int(req.params.id), req.body?.reason)));
  r.get('/receivables', need('payments', 'reports'), wrap(() => core.receivables(db())));

  // ───── Expenses ─────
  r.get('/expenses', need('expenses'), wrap((req) => {
    const { first, last } = core.monthBounds();
    const from = core.dateOr(req.query.from, first), to = core.dateOr(req.query.to, last);
    return db().prepare('SELECT e.*, u.name user_name, s.name staff_name FROM expenses e LEFT JOIN users u ON u.id=e.user_id LEFT JOIN staff s ON s.id=e.staff_id WHERE e.date BETWEEN ? AND ? ORDER BY e.date DESC, e.id DESC').all(from, to);
  }));
  r.post('/expenses', need('expenses'), wrap((req) => core.addExpense(db(), me(req), req.body ?? {})));
  r.post('/expenses/:id/void', need('expenses.void'), wrap((req) => core.voidExpense(db(), me(req), int(req.params.id), req.body?.reason)));

  // ───── Inventory ─────
  r.get('/products', need('inventory.view', 'sales', 'services.edit'), wrap((req) => {
    const rows = db().prepare('SELECT * FROM products WHERE active=1 ORDER BY name').all() as any[];
    return can(me(req).role, 'inventory.edit') ? rows.map((p) => ({ ...p, value: Math.round(Math.max(0, p.stock) * p.cost) }))
      : rows.map(({ cost, ...p }) => p);
  }));
  r.post('/products', need('inventory.edit'), wrap((req) => core.saveProduct(db(), me(req), req.body ?? {})));
  r.put('/products/:id', need('records.edit'), wrap((req) => core.saveProduct(db(), me(req), { ...req.body, id: int(req.params.id) })));
  r.delete('/products/:id', need('records.edit'), wrap((req) => {
    db().prepare('UPDATE products SET active=0 WHERE id=?').run(req.params.id);
    audit(db(), me(req), 'PRODUCT_ARCHIVE', 'product', int(req.params.id), null); return { ok: true };
  }));
  r.get('/products/:id/moves', need('inventory.edit'), wrap((req) => db().prepare('SELECT m.*, u.name user_name FROM stock_moves m LEFT JOIN users u ON u.id=m.user_id WHERE product_id=? ORDER BY m.id DESC LIMIT 200').all(req.params.id)));
  r.get('/suppliers', need('inventory.edit'), wrap(() => db().prepare('SELECT * FROM suppliers ORDER BY name').all()));
  r.get('/purchases', need('inventory.edit'), wrap(() => db().prepare(`SELECT p.*, s.name supplier, u.name user_name, (SELECT GROUP_CONCAT(pr.name || ' × ' || i.qty, ', ') FROM purchase_items i JOIN products pr ON pr.id=i.product_id WHERE i.purchase_id=p.id) items
    FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN users u ON u.id=p.user_id ORDER BY p.id DESC LIMIT 200`).all()));
  r.post('/purchases', need('inventory.edit'), wrap((req) => core.addPurchase(db(), me(req), req.body ?? {})));
  r.post('/stock/adjust', need('records.edit'), wrap((req) => core.adjustStock(db(), me(req), req.body ?? {})));

  // ───── Reports ─────
  r.get('/reports/pnl', need('reports'), wrap((req) => {
    const { first, last } = core.monthBounds();
    const from = core.dateOr(req.query.from, first), to = core.dateOr(req.query.to, last);
    return { ...core.pnl(db(), from, to), series: core.dailySeries(db(), from, to),
      services: db().prepare(`SELECT i.name, COUNT(*) n, SUM(i.total) revenue, SUM(i.cost) cost FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.status='completed' AND s.date BETWEEN ? AND ? GROUP BY i.kind, i.ref_id ORDER BY revenue DESC`).all(from, to),
      methods: db().prepare("SELECT method, SUM(amount) amount FROM payments WHERE status='ok' AND date BETWEEN ? AND ? GROUP BY method").all(from, to) };
  }));
  r.get('/reports/monthly', need('reports'), wrap((req) => {
    const y = int(req.query.year) || Number(today().slice(0, 4));
    return Array.from({ length: 12 }, (_, i) => {
      const m = String(i + 1).padStart(2, '0');
      return { month: `${y}-${m}`, ...core.pnl(db(), `${y}-${m}-01`, new Date(Date.UTC(y, i + 1, 0)).toISOString().slice(0, 10)) };
    });
  }));

  // ───── My page (every role) ─────
  r.get('/my', need('my'), wrap((req) => {
    const { first, last } = core.monthBounds();
    const sid = me(req).staff_id;
    return { staff: sid ? db().prepare('SELECT id,name,position FROM staff WHERE id=?').get(sid) : null, month: { first, last },
      performance: sid ? core.staffPerformance(db(), sid, core.dateOr(req.query.from, first), core.dateOr(req.query.to, last)) : null };
  }));

  // ───── Audit & settings ─────
  r.get('/audit', need('audit'), wrap((req) => {
    const q = `%${String(req.query.q ?? '')}%`;
    return db().prepare('SELECT * FROM audit_log WHERE action LIKE ? OR IFNULL(user_name,\'\') LIKE ? OR IFNULL(details,\'\') LIKE ? ORDER BY id DESC LIMIT 500').all(q, q, q);
  }));
  r.put('/settings', need('settings'), wrap((req) => {
    const b = req.body ?? {};
    const before: Record<string, unknown> = {};
    const set = (k: string, v: string) => { before[k] = setting(k); db().prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v); };
    if (typeof b.business_name === 'string' && b.business_name.trim()) set('business_name', b.business_name.trim().slice(0, 100));
    if (b.reminder_days !== undefined) {
      const d = int(b.reminder_days);
      if (d < 1 || d > 365) throw new BizError('Days until the next visit must be between 1 and 365.');
      set('reminder_days', String(d));
    }
    if (typeof b.reminder_message === 'string' && b.reminder_message.trim()) set('reminder_message', b.reminder_message.trim().slice(0, 600));
    if (typeof b.reminder_sender === 'string') set('reminder_sender', b.reminder_sender.replace(/[^\d+ ]/g, '').trim().slice(0, 20));
    for (const k of ['expense_categories', 'service_categories', 'payment_methods']) if (Array.isArray(b[k])) {
      const list = [...new Set(b[k].map((x: unknown) => String(x).trim()).filter(Boolean))];
      if (k === 'expense_categories' && !list.includes('Salaries')) list.unshift('Salaries');
      set(k, JSON.stringify(list));
    }
    audit(db(), me(req), 'SETTINGS_UPDATE', 'settings', null, { before, after: b });
    return { ok: true };
  }));
  r.get('/backup', need('settings'), wrap((req, res) => {
    // Full copy of every table as JSON (works with the local file and with Turso).
    const tables = (db().prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as any[]).map((t) => t.name);
    const out: Record<string, unknown[]> = {};
    for (const t of tables) out[t] = t === 'users' ? db().prepare('SELECT id,name,username,role,staff_id,active,created_at FROM users').all() : db().prepare(`SELECT * FROM ${t}`).all();
    audit(db(), me(req), 'BACKUP_DOWNLOAD', null, null, null);
    res.setHeader('Content-Disposition', `attachment; filename="sardam-backup-${today()}.json"`);
    return { exported_at: nowIso(), tables: out };
  }));
  r.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof BizError) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.', code: 'SERVER' });
  });
  return r;
}
