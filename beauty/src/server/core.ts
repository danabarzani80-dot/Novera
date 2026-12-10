import type { DB } from './db';

export type Role = 'owner' | 'manager' | 'receptionist' | 'employee';
export interface Actor { id: number; name: string; role: Role; staff_id?: number | null }

export class BizError extends Error {
  constructor(message: string, public code = 'BUSINESS_RULE', public status = 400) { super(message); }
}

// ───────── Permissions ─────────
export type Perm =
  | 'dashboard' | 'customers' | 'services.view' | 'services.edit' | 'staff' | 'users' | 'sales' | 'sales.void'
  | 'sales.price' | 'payments' | 'payments.void' | 'expenses' | 'expenses.void' | 'inventory.view' | 'inventory.edit'
  | 'reports' | 'audit' | 'settings' | 'my' | 'records.edit';
const PERMS: Record<Role, Perm[]> = {
  owner: ['dashboard', 'customers', 'services.view', 'services.edit', 'staff', 'users', 'sales', 'sales.void', 'sales.price', 'payments',
    'payments.void', 'expenses', 'expenses.void', 'inventory.view', 'inventory.edit', 'reports', 'audit', 'settings', 'my',
    // Only the owner may change or remove anything once it is saved (customers, services, staff, products, stock counts).
    'records.edit'],
  manager: ['dashboard', 'customers', 'services.view', 'services.edit', 'staff', 'sales', 'sales.price', 'payments', 'expenses',
    'inventory.view', 'inventory.edit', 'reports', 'my'],
  receptionist: ['customers', 'services.view', 'sales', 'payments', 'inventory.view', 'my'],
  employee: ['services.view', 'my'],
};
export const can = (role: Role, p: Perm) => PERMS[role]?.includes(p) ?? false;
export const permsOf = (role: Role) => PERMS[role] ?? [];

// ───────── Helpers ─────────
export const nowIso = () => new Date().toISOString();
/** Calendar date in Iraq (Asia/Baghdad, UTC+3), whatever the server's own time zone. */
export const today = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(d);
export const int = (v: unknown) => Math.round(Number(v) || 0);
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
export const dateOr = (s: unknown, fallback = today()) => (isDate(s) ? String(s) : fallback);
export const addDays = (date: string, n: number) => { const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const text = (v: unknown, max = 500) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);

export function noteStep(db: DB): number {
  return Math.max(1, int((db.prepare("SELECT value FROM settings WHERE key='note_step'").get() as any)?.value ?? 250));
}
/** Money in IQD must be payable in notes (default 250 IQD steps). */
export function money(db: DB, v: unknown, label: string, allowZero = true): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || Math.round(n) !== n) throw new BizError(`${label} must be a whole amount in IQD.`);
  if (!allowZero && n === 0) throw new BizError(`${label} must be more than 0.`);
  const step = noteStep(db);
  if (n % step !== 0) throw new BizError(`${label} must be in steps of ${step} IQD.`);
  return n;
}
const qtyOf = (v: unknown, label = 'Quantity') => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new BizError(`${label} must be more than 0.`);
  return Math.round(n * 1000) / 1000;
};

export function audit(db: DB, a: Actor | null, action: string, entity: string | null, entityId: number | null, details: unknown) {
  db.prepare('INSERT INTO audit_log (ts,user_id,user_name,role,action,entity,entity_id,details) VALUES (?,?,?,?,?,?,?,?)')
    .run(nowIso(), a?.id ?? null, a?.name ?? null, a?.role ?? null, action, entity, entityId, details === undefined ? null : JSON.stringify(details));
}

function stockMove(db: DB, a: Actor, productId: number, qty: number, reason: string, ref: string | null, unitCost: number, note?: string | null) {
  db.prepare('UPDATE products SET stock = ROUND(stock + ?, 3) WHERE id = ?').run(qty, productId);
  db.prepare('INSERT INTO stock_moves (product_id,qty,reason,ref,unit_cost,note,user_id,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(productId, qty, reason, ref, unitCost, note ?? null, a.id, nowIso());
}

// ───────── Customers ─────────
export function customerBalance(db: DB, customerId: number): number {
  const s = (db.prepare("SELECT COALESCE(SUM(total),0) t FROM sales WHERE customer_id=? AND status='completed'").get(customerId) as any).t;
  const p = (db.prepare("SELECT COALESCE(SUM(amount),0) t FROM payments WHERE customer_id=? AND status='ok'").get(customerId) as any).t;
  return s - p;
}
export function saveCustomer(db: DB, a: Actor, b: any) {
  const name = text(b.name, 120);
  if (!name) throw new BizError('Customer name is required.');
  const ids = [...new Set((Array.isArray(b.service_ids) ? b.service_ids : []).map((x: unknown) => int(x)).filter((x: number) => x > 0))] as number[];
  for (const sid of ids) if (!db.prepare('SELECT 1 FROM services WHERE id=?').get(sid)) throw new BizError('Unknown service.');
  const before = b.id ? db.prepare('SELECT * FROM customers WHERE id=?').get(b.id) as any : null;
  if (b.id && !before) throw new BizError('Customer not found.', 'NOT_FOUND', 404);
  // Date of birth is no longer asked for; an existing one is kept as it was.
  const birth = b.birth_date === undefined ? before?.birth_date ?? null : isDate(b.birth_date) ? b.birth_date : null;
  const prefs = b.preferences === undefined ? before?.preferences ?? null : text(b.preferences, 1000);
  const f = [name, text(b.phone, 40), text(b.gender, 10), birth, text(b.notes, 2000), prefs, JSON.stringify(ids)];
  if (b.id) {
    db.prepare('UPDATE customers SET name=?,phone=?,gender=?,birth_date=?,notes=?,preferences=?,service_ids=? WHERE id=?').run(...f, b.id);
    audit(db, a, 'CUSTOMER_UPDATE', 'customer', int(b.id), { before, after: f });
    return { id: int(b.id) };
  }
  const id = Number(db.prepare('INSERT INTO customers (name,phone,gender,birth_date,notes,preferences,service_ids,created_at) VALUES (?,?,?,?,?,?,?,?)').run(...f, nowIso()).lastInsertRowid);
  audit(db, a, 'CUSTOMER_CREATE', 'customer', id, { name });
  return { id };
}

// ───────── Sales ─────────
export interface SaleItemIn { kind: 'service' | 'product'; ref_id: number; qty?: number; price?: number; staff_id?: number | null }
export interface SaleIn { customer_id?: number | null; date?: string; items: SaleItemIn[]; discount?: number; paid?: number; method?: string; note?: string; next_visit_days?: number | null }

function nextSaleNumber(db: DB, date: string) {
  const prefix = 'S-' + date.replace(/-/g, '') + '-';
  const n = (db.prepare('SELECT COUNT(*) c FROM sales WHERE number LIKE ?').get(prefix + '%') as any).c + 1;
  return prefix + String(n).padStart(4, '0');
}

export function createSale(db: DB, a: Actor, input: SaleIn) {
  return db.transaction(() => {
    if (!Array.isArray(input.items) || input.items.length === 0) throw new BizError('Add at least one service or product.');
    const date = dateOr(input.date);
    const customerId = input.customer_id ? int(input.customer_id) : null;
    if (customerId && !db.prepare('SELECT 1 FROM customers WHERE id=? AND active=1').get(customerId)) throw new BizError('Customer not found.', 'NOT_FOUND', 404);
    const priceEdit = can(a.role, 'sales.price');
    type Line = { kind: 'service' | 'product'; ref_id: number; name: string; qty: number; price: number; total: number; cost: number; staff_id: number | null;
      uses: { product_id: number; qty: number; cost: number }[] };
    const lines: Line[] = [];
    const need = new Map<number, number>(); // product stock needed for products sold
    for (const it of input.items) {
      const qty = qtyOf(it.qty ?? 1);
      const staffId = it.staff_id ? int(it.staff_id) : null;
      if (staffId && !db.prepare('SELECT 1 FROM staff WHERE id=?').get(staffId)) throw new BizError('Staff member not found.', 'NOT_FOUND', 404);
      if (it.kind === 'service') {
        const s = db.prepare('SELECT * FROM services WHERE id=? AND active=1').get(int(it.ref_id)) as any;
        if (!s) throw new BizError('Service not found.', 'NOT_FOUND', 404);
        if (Math.round(qty) !== qty) throw new BizError('A service is counted in whole sessions.');
        let price = s.price;
        if (it.price !== undefined && it.price !== null && int(it.price) !== s.price) {
          if (!priceEdit) throw new BizError('Only the owner or manager can change a price. Use a discount instead.', 'FORBIDDEN', 403);
          price = money(db, it.price, 'Price');
        }
        const uses = (db.prepare('SELECT sp.product_id, sp.qty, p.cost FROM service_products sp JOIN products p ON p.id=sp.product_id WHERE sp.service_id=?').all(s.id) as any[])
          .map((u) => ({ product_id: u.product_id, qty: Math.round(u.qty * qty * 1000) / 1000, cost: u.cost }));
        const cost = Math.round(uses.reduce((t, u) => t + u.qty * u.cost, 0));
        lines.push({ kind: 'service', ref_id: s.id, name: s.name, qty, price, total: price * qty, cost, staff_id: staffId, uses });
      } else if (it.kind === 'product') {
        const p = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(int(it.ref_id)) as any;
        if (!p) throw new BizError('Product not found.', 'NOT_FOUND', 404);
        if (!p.sellable) throw new BizError(`${p.name} is for use in services only, not for sale.`);
        let price = p.price;
        if (it.price !== undefined && it.price !== null && int(it.price) !== p.price) {
          if (!priceEdit) throw new BizError('Only the owner or manager can change a price. Use a discount instead.', 'FORBIDDEN', 403);
          price = money(db, it.price, 'Price');
        }
        need.set(p.id, (need.get(p.id) ?? 0) + qty);
        lines.push({ kind: 'product', ref_id: p.id, name: p.name, qty, price, total: Math.round(price * qty), cost: Math.round(p.cost * qty), staff_id: staffId, uses: [] });
      } else throw new BizError('Unknown item type.');
    }
    for (const [pid, q] of need) {
      const p = db.prepare('SELECT name, stock FROM products WHERE id=?').get(pid) as any;
      if (p.stock < q) throw new BizError(`Not enough ${p.name} in stock (have ${p.stock}, need ${q}).`, 'NO_STOCK');
    }
    const subtotal = lines.reduce((t, l) => t + l.total, 0);
    const discount = money(db, input.discount ?? 0, 'Discount');
    if (discount > subtotal) throw new BizError('Discount cannot be more than the total.');
    const total = subtotal - discount;
    const paid = money(db, input.paid ?? total, 'Amount paid');
    if (paid > total) throw new BizError('Amount paid cannot be more than the total.');
    if (paid < total && !customerId) throw new BizError('Choose the customer when part of the bill is left unpaid.');
    const method = text(input.method, 20) || 'cash';
    const cost = lines.reduce((t, l) => t + l.cost, 0);
    const number = nextSaleNumber(db, date);
    const id = Number(db.prepare('INSERT INTO sales (number,customer_id,date,subtotal,discount,total,cost,note,user_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(number, customerId, date, subtotal, discount, total, cost, text(input.note), a.id, nowIso()).lastInsertRowid);
    const insItem = db.prepare('INSERT INTO sale_items (sale_id,kind,ref_id,name,qty,price,total,cost,staff_id) VALUES (?,?,?,?,?,?,?,?,?)');
    for (const l of lines) {
      insItem.run(id, l.kind, l.ref_id, l.name, l.qty, l.price, l.total, l.cost, l.staff_id);
      if (l.kind === 'product') stockMove(db, a, l.ref_id, -l.qty, 'sale', number, Math.round(l.cost / l.qty));
      for (const u of l.uses) stockMove(db, a, u.product_id, -u.qty, 'service', number, u.cost, l.name);
    }
    if (paid > 0) db.prepare('INSERT INTO payments (customer_id,sale_id,amount,method,date,user_id,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(customerId, id, paid, method, date, a.id, nowIso());
    // Next-visit reminder. The customer came back, so her earlier reminders are done.
    let reminder: { due_date: string } | null = null;
    if (customerId) {
      db.prepare("UPDATE reminders SET status='done', closed_at=? WHERE customer_id=? AND status IN ('pending','sent')").run(nowIso(), customerId);
      const svc = lines.filter((l) => l.kind === 'service').map((l) => l.name);
      const fallback = int((db.prepare("SELECT value FROM settings WHERE key='reminder_days'").get() as any)?.value ?? 20);
      const days = input.next_visit_days === undefined || input.next_visit_days === null ? fallback : int(input.next_visit_days);
      if (days < 0 || days > 365) throw new BizError('Next visit must be between 0 and 365 days.');
      if (days > 0 && svc.length) {
        const due = addDays(date, days);
        db.prepare('INSERT INTO reminders (customer_id,sale_id,due_date,days,services,created_at) VALUES (?,?,?,?,?,?)').run(customerId, id, due, days, [...new Set(svc)].join(', '), nowIso());
        reminder = { due_date: due };
      }
    }
    audit(db, a, 'SALE_CREATE', 'sale', id, { number, total, discount, paid, items: lines.map((l) => [l.kind, l.name, l.qty, l.price]), next_visit: reminder?.due_date ?? null });
    return { id, number, total, paid, balance: total - paid, reminder };
  })();
}

export function voidSale(db: DB, a: Actor, id: number, reason: unknown) {
  return db.transaction(() => {
    const r = text(reason);
    if (!r) throw new BizError('Write the reason for cancelling this sale.');
    const s = db.prepare('SELECT * FROM sales WHERE id=?').get(id) as any;
    if (!s) throw new BizError('Sale not found.', 'NOT_FOUND', 404);
    if (s.status !== 'completed') throw new BizError('This sale is already cancelled.');
    db.prepare("UPDATE sales SET status='void', void_reason=?, void_by=?, void_at=? WHERE id=?").run(r, a.id, nowIso(), id);
    db.prepare("UPDATE payments SET status='void', void_reason=?, void_by=?, void_at=? WHERE sale_id=? AND status='ok'").run('Sale cancelled: ' + r, a.id, nowIso(), id);
    for (const m of db.prepare("SELECT * FROM stock_moves WHERE ref=? AND reason IN ('sale','service')").all(s.number) as any[])
      stockMove(db, a, m.product_id, -m.qty, 'void', s.number, m.unit_cost, 'Cancelled sale');
    db.prepare("UPDATE reminders SET status='cancelled', closed_at=? WHERE sale_id=? AND status IN ('pending','sent')").run(nowIso(), id);
    audit(db, a, 'SALE_VOID', 'sale', id, { number: s.number, total: s.total, reason: r });
    return { ok: true };
  })();
}

export function addPayment(db: DB, a: Actor, b: any) {
  const customerId = int(b.customer_id);
  if (!db.prepare('SELECT 1 FROM customers WHERE id=?').get(customerId)) throw new BizError('Customer not found.', 'NOT_FOUND', 404);
  const amount = money(db, b.amount, 'Amount', false);
  const bal = customerBalance(db, customerId);
  if (amount > bal) throw new BizError(`This customer owes ${bal.toLocaleString('en-US')} IQD; the payment cannot be more.`);
  const id = Number(db.prepare('INSERT INTO payments (customer_id,amount,method,date,note,user_id,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(customerId, amount, text(b.method, 20) || 'cash', dateOr(b.date), text(b.note), a.id, nowIso()).lastInsertRowid);
  audit(db, a, 'PAYMENT_CREATE', 'payment', id, { customer: customerId, amount });
  return { id, balance: bal - amount };
}
export function voidPayment(db: DB, a: Actor, id: number, reason: unknown) {
  const r = text(reason);
  if (!r) throw new BizError('Write the reason for cancelling this payment.');
  const p = db.prepare('SELECT * FROM payments WHERE id=?').get(id) as any;
  if (!p) throw new BizError('Payment not found.', 'NOT_FOUND', 404);
  if (p.status !== 'ok') throw new BizError('This payment is already cancelled.');
  db.prepare("UPDATE payments SET status='void', void_reason=?, void_by=?, void_at=? WHERE id=?").run(r, a.id, nowIso(), id);
  audit(db, a, 'PAYMENT_VOID', 'payment', id, { amount: p.amount, reason: r });
  return { ok: true };
}

// ───────── Expenses ─────────
export function addExpense(db: DB, a: Actor, b: any) {
  const cats = JSON.parse((db.prepare("SELECT value FROM settings WHERE key='expense_categories'").get() as any).value) as string[];
  const category = text(b.category, 60);
  if (!category || !cats.includes(category)) throw new BizError('Choose an expense category.');
  const amount = money(db, b.amount, 'Amount', false);
  const staffId = b.staff_id ? int(b.staff_id) : null;
  if (staffId && !db.prepare('SELECT 1 FROM staff WHERE id=?').get(staffId)) throw new BizError('Staff member not found.', 'NOT_FOUND', 404);
  const description = text(b.description);
  if (!description && !staffId) throw new BizError('Write what the expense was for.');
  const id = Number(db.prepare('INSERT INTO expenses (date,category,amount,description,staff_id,method,user_id,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(dateOr(b.date), category, amount, description, staffId, text(b.method, 20) || 'cash', a.id, nowIso()).lastInsertRowid);
  audit(db, a, 'EXPENSE_CREATE', 'expense', id, { category, amount, description });
  return { id };
}
export function voidExpense(db: DB, a: Actor, id: number, reason: unknown) {
  const r = text(reason);
  if (!r) throw new BizError('Write the reason for cancelling this expense.');
  const e = db.prepare('SELECT * FROM expenses WHERE id=?').get(id) as any;
  if (!e) throw new BizError('Expense not found.', 'NOT_FOUND', 404);
  if (e.status !== 'ok') throw new BizError('This expense is already cancelled.');
  db.prepare("UPDATE expenses SET status='void', void_reason=?, void_by=?, void_at=? WHERE id=?").run(r, a.id, nowIso(), id);
  audit(db, a, 'EXPENSE_VOID', 'expense', id, { amount: e.amount, reason: r });
  return { ok: true };
}

// ───────── Inventory ─────────
export function saveProduct(db: DB, a: Actor, b: any) {
  const name = text(b.name, 120);
  if (!name) throw new BizError('Product name is required.');
  const cost = int(b.cost);
  if (cost < 0) throw new BizError('Cost cannot be negative.');
  const sellable = b.sellable === false || b.sellable === 0 ? 0 : 1;
  const price = sellable ? money(db, b.price ?? 0, 'Selling price') : 0;
  const f = [name, text(b.category, 60), text(b.unit, 20) || 'pcs', price, Math.max(0, Number(b.reorder_level) || 0), isDate(b.expiry_date) ? b.expiry_date : null, sellable];
  if (b.id) {
    const before = db.prepare('SELECT * FROM products WHERE id=?').get(b.id) as any;
    if (!before) throw new BizError('Product not found.', 'NOT_FOUND', 404);
    db.prepare('UPDATE products SET name=?,category=?,unit=?,price=?,reorder_level=?,expiry_date=?,sellable=? WHERE id=?').run(...f, b.id);
    if (cost !== before.cost) db.prepare('UPDATE products SET cost=? WHERE id=?').run(cost, b.id);
    audit(db, a, 'PRODUCT_UPDATE', 'product', int(b.id), { before, after: { name, cost, price, sellable } });
    return { id: int(b.id) };
  }
  const id = Number(db.prepare('INSERT INTO products (name,category,unit,price,reorder_level,expiry_date,sellable,cost,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(...f, cost, nowIso()).lastInsertRowid);
  const opening = Number(b.opening_stock) || 0;
  if (opening > 0) stockMove(db, a, id, opening, 'opening', null, cost, 'Opening stock');
  audit(db, a, 'PRODUCT_CREATE', 'product', id, { name, cost, price, opening });
  return { id };
}

export function addPurchase(db: DB, a: Actor, b: any) {
  return db.transaction(() => {
    if (!Array.isArray(b.items) || !b.items.length) throw new BizError('Add at least one product.');
    let supplierId: number | null = b.supplier_id ? int(b.supplier_id) : null;
    if (!supplierId && text(b.supplier_name)) {
      supplierId = Number(db.prepare('INSERT INTO suppliers (name,phone,created_at) VALUES (?,?,?)').run(text(b.supplier_name, 120), text(b.supplier_phone, 40), nowIso()).lastInsertRowid);
    }
    const items = b.items.map((it: any) => {
      const p = db.prepare('SELECT * FROM products WHERE id=?').get(int(it.product_id)) as any;
      if (!p) throw new BizError('Product not found.', 'NOT_FOUND', 404);
      const cost = int(it.cost);
      if (cost < 0) throw new BizError('Cost cannot be negative.');
      return { p, qty: qtyOf(it.qty), cost, expiry: isDate(it.expiry_date) ? it.expiry_date : null };
    });
    const total = Math.round(items.reduce((t: number, i: any) => t + i.qty * i.cost, 0));
    const date = dateOr(b.date);
    const id = Number(db.prepare('INSERT INTO purchases (supplier_id,invoice_no,date,total,note,user_id,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(supplierId, text(b.invoice_no, 40), date, total, text(b.note), a.id, nowIso()).lastInsertRowid);
    for (const i of items) {
      db.prepare('INSERT INTO purchase_items (purchase_id,product_id,qty,cost,expiry_date) VALUES (?,?,?,?,?)').run(id, i.p.id, i.qty, i.cost, i.expiry);
      const cur = db.prepare('SELECT stock, cost FROM products WHERE id=?').get(i.p.id) as any;
      // Weighted average cost keeps the value of stock on hand correct.
      const base = Math.max(0, cur.stock);
      const avg = base > 0 ? Math.round((base * cur.cost + i.qty * i.cost) / (base + i.qty)) : i.cost;
      db.prepare('UPDATE products SET cost=? WHERE id=?').run(avg, i.p.id);
      if (i.expiry) db.prepare('UPDATE products SET expiry_date=? WHERE id=?').run(i.expiry, i.p.id);
      stockMove(db, a, i.p.id, i.qty, 'purchase', 'P-' + id, i.cost);
    }
    audit(db, a, 'PURCHASE_CREATE', 'purchase', id, { supplier: supplierId, invoice: b.invoice_no, total });
    return { id, total };
  })();
}

export function adjustStock(db: DB, a: Actor, b: any) {
  const p = db.prepare('SELECT * FROM products WHERE id=?').get(int(b.product_id)) as any;
  if (!p) throw new BizError('Product not found.', 'NOT_FOUND', 404);
  const counted = Number(b.counted);
  if (!Number.isFinite(counted) || counted < 0) throw new BizError('Counted quantity cannot be negative.');
  const reason = text(b.reason);
  if (!reason) throw new BizError('Write the reason for the stock correction.');
  const diff = Math.round((counted - p.stock) * 1000) / 1000;
  if (diff === 0) return { ok: true, diff: 0 };
  stockMove(db, a, p.id, diff, 'adjust', null, p.cost, reason);
  audit(db, a, 'STOCK_ADJUST', 'product', p.id, { name: p.name, system: p.stock, counted, diff, value: Math.round(diff * p.cost), reason });
  return { ok: true, diff };
}

// ───────── Reports ─────────
export function pnl(db: DB, from: string, to: string) {
  const one = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as any);
  const s = one("SELECT COUNT(*) n, COALESCE(SUM(subtotal),0) gross, COALESCE(SUM(discount),0) disc, COALESCE(SUM(total),0) rev, COALESCE(SUM(cost),0) cogs FROM sales WHERE status='completed' AND date BETWEEN ? AND ?", from, to);
  const cash = one("SELECT COALESCE(SUM(amount),0) t FROM payments WHERE status='ok' AND date BETWEEN ? AND ?", from, to).t;
  const exp = db.prepare("SELECT category, COALESCE(SUM(amount),0) amount FROM expenses WHERE status='ok' AND date BETWEEN ? AND ? GROUP BY category ORDER BY amount DESC").all(from, to) as any[];
  const expenses = exp.reduce((t, e) => t + e.amount, 0);
  const loss = -one("SELECT COALESCE(SUM(qty*unit_cost),0) v FROM stock_moves WHERE reason='adjust' AND substr(created_at,1,10) BETWEEN ? AND ?", from, to).v;
  const purchases = one("SELECT COALESCE(SUM(total),0) t FROM purchases WHERE status='ok' AND date BETWEEN ? AND ?", from, to).t;
  const gross_profit = s.rev - s.cogs;
  return {
    from, to, sales_count: s.n, gross_sales: s.gross, discounts: s.disc, revenue: s.rev, cogs: s.cogs, gross_profit,
    expenses, expense_breakdown: exp, stock_loss: Math.round(loss), net_profit: gross_profit - expenses - Math.round(loss),
    cash_collected: cash, unpaid_from_period: s.rev - one("SELECT COALESCE(SUM(p.amount),0) t FROM payments p JOIN sales x ON x.id=p.sale_id WHERE p.status='ok' AND x.status='completed' AND x.date BETWEEN ? AND ?", from, to).t,
    stock_purchases: purchases,
  };
}

export function dailySeries(db: DB, from: string, to: string) {
  const days: string[] = [];
  for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z') && days.length < 400; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const rev = new Map((db.prepare("SELECT date, SUM(total) t, SUM(cost) c FROM sales WHERE status='completed' AND date BETWEEN ? AND ? GROUP BY date").all(from, to) as any[]).map((r) => [r.date, r]));
  const exp = new Map((db.prepare("SELECT date, SUM(amount) t FROM expenses WHERE status='ok' AND date BETWEEN ? AND ? GROUP BY date").all(from, to) as any[]).map((r) => [r.date, r.t]));
  const cash = new Map((db.prepare("SELECT date, SUM(amount) t FROM payments WHERE status='ok' AND date BETWEEN ? AND ? GROUP BY date").all(from, to) as any[]).map((r) => [r.date, r.t]));
  return days.map((d) => {
    const r = rev.get(d) as any; const revenue = r?.t ?? 0; const cogs = r?.c ?? 0; const expenses = (exp.get(d) as number) ?? 0;
    return { date: d, revenue, cogs, expenses, cash: (cash.get(d) as number) ?? 0, profit: revenue - cogs - expenses };
  });
}

export function receivables(db: DB) {
  return db.prepare(`SELECT c.id, c.name, c.phone,
      (SELECT COALESCE(SUM(total),0) FROM sales WHERE customer_id=c.id AND status='completed')
    - (SELECT COALESCE(SUM(amount),0) FROM payments WHERE customer_id=c.id AND status='ok') balance
    FROM customers c WHERE balance > 0 ORDER BY balance DESC`).all() as any[];
}

export function monthBounds(d = today()) {
  const [y, m] = d.split('-').map(Number);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
  return { first, last, prevFirst: `${py}-${String(pm).padStart(2, '0')}-01`, prevLast: new Date(Date.UTC(py, pm, 0)).toISOString().slice(0, 10) };
}

export function dashboard(db: DB) {
  const t = today();
  const { first, last, prevFirst, prevLast } = monthBounds(t);
  const cur = pnl(db, first, last), prev = pnl(db, prevFirst, prevLast);
  const one = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as any);
  const recv = receivables(db);
  const from30 = new Date(Date.parse(t + 'T00:00:00Z') - 29 * 86400000).toISOString().slice(0, 10);
  return {
    today: t, month: { first, last }, current: cur, previous: prev,
    today_sales: one("SELECT COUNT(*) n, COALESCE(SUM(total),0) t FROM sales WHERE status='completed' AND date=?", t),
    customers: {
      total: one('SELECT COUNT(*) n FROM customers WHERE active=1').n,
      new_this_month: one('SELECT COUNT(*) n FROM customers WHERE substr(created_at,1,10) BETWEEN ? AND ?', first, last).n,
      new_last_month: one('SELECT COUNT(*) n FROM customers WHERE substr(created_at,1,10) BETWEEN ? AND ?', prevFirst, prevLast).n,
    },
    receivables: { total: recv.reduce((s, r) => s + r.balance, 0), count: recv.length },
    series: dailySeries(db, from30, t),
    top_services: db.prepare(`SELECT i.name, COUNT(*) n, SUM(i.total) revenue FROM sale_items i JOIN sales s ON s.id=i.sale_id
      WHERE s.status='completed' AND i.kind='service' AND s.date BETWEEN ? AND ? GROUP BY i.ref_id ORDER BY revenue DESC LIMIT 6`).all(first, last),
    staff: db.prepare(`SELECT st.id, st.name, st.position, COUNT(i.id) n, COALESCE(SUM(i.total),0) revenue FROM staff st
      LEFT JOIN sale_items i ON i.staff_id=st.id AND i.sale_id IN (SELECT id FROM sales WHERE status='completed' AND date BETWEEN ? AND ?)
      WHERE st.active=1 GROUP BY st.id ORDER BY revenue DESC LIMIT 6`).all(first, last),
    low_stock: db.prepare('SELECT id, name, unit, stock, reorder_level FROM products WHERE active=1 AND stock <= reorder_level ORDER BY stock - reorder_level LIMIT 8').all(),
    expiring: db.prepare("SELECT id, name, expiry_date, stock FROM products WHERE active=1 AND stock > 0 AND expiry_date IS NOT NULL AND expiry_date <= date(?, '+60 day') ORDER BY expiry_date LIMIT 8").all(t),
    recent: db.prepare(`SELECT s.id, s.number, s.date, s.total, c.name customer, (SELECT GROUP_CONCAT(name, ', ') FROM sale_items WHERE sale_id=s.id) items
      FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.status='completed' ORDER BY s.id DESC LIMIT 6`).all(),
  };
}

/** What one staff member did: for the employee's own page and the staff list. */
export function staffPerformance(db: DB, staffId: number, from: string, to: string) {
  const r = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(i.total),0) revenue FROM sale_items i JOIN sales s ON s.id=i.sale_id
    WHERE s.status='completed' AND i.staff_id=? AND s.date BETWEEN ? AND ?`).get(staffId, from, to) as any;
  const items = db.prepare(`SELECT s.date, s.number, i.name, i.qty, i.total, c.name customer FROM sale_items i JOIN sales s ON s.id=i.sale_id
    LEFT JOIN customers c ON c.id=s.customer_id WHERE s.status='completed' AND i.staff_id=? AND s.date BETWEEN ? AND ? ORDER BY s.id DESC LIMIT 200`).all(staffId, from, to);
  return { count: r.n, revenue: r.revenue, items };
}

// ───────── Next-visit reminders ─────────
export function listReminders(db: DB, scope: string) {
  const t = today();
  const base = `SELECT r.*, c.name customer_name, c.phone, (SELECT MAX(date) FROM sales WHERE customer_id=r.customer_id AND status='completed') last_visit, u.name sent_by_name
    FROM reminders r JOIN customers c ON c.id=r.customer_id LEFT JOIN users u ON u.id=r.sent_by WHERE c.active=1 AND `;
  if (scope === 'upcoming') return db.prepare(base + "r.status='pending' AND r.due_date > ? AND r.due_date <= ? ORDER BY r.due_date, r.id").all(t, addDays(t, 14));
  if (scope === 'sent') return db.prepare(base + "r.status IN ('sent','skipped') ORDER BY COALESCE(r.sent_at, r.closed_at) DESC LIMIT 200").all();
  return db.prepare(base + "r.status='pending' AND r.due_date <= ? ORDER BY r.due_date, r.id").all(t);
}
export function remindersDue(db: DB) {
  return (db.prepare("SELECT COUNT(*) n FROM reminders r JOIN customers c ON c.id=r.customer_id WHERE c.active=1 AND r.status='pending' AND r.due_date <= ?").get(today()) as any).n as number;
}
export function markReminder(db: DB, a: Actor, id: number, action: 'sent' | 'skipped', note?: unknown) {
  const r = db.prepare('SELECT * FROM reminders WHERE id=?').get(id) as any;
  if (!r) throw new BizError('Reminder not found.', 'NOT_FOUND', 404);
  if (r.status !== 'pending') throw new BizError('This reminder is already closed.');
  const n = text(note);
  if (action === 'skipped' && !n) throw new BizError('Write why this reminder is skipped.');
  db.prepare('UPDATE reminders SET status=?, note=?, sent_at=?, sent_by=?, closed_at=? WHERE id=?')
    .run(action, n, action === 'sent' ? nowIso() : null, a.id, nowIso(), id);
  audit(db, a, action === 'sent' ? 'REMINDER_SENT' : 'REMINDER_SKIPPED', 'customer', r.customer_id, { reminder: id, due: r.due_date, note: n });
  return { ok: true };
}

// ───────── Removing a customer (owner only) ─────────
export function removeCustomer(db: DB, a: Actor, id: number) {
  return db.transaction(() => {
    const c = db.prepare('SELECT * FROM customers WHERE id=?').get(id) as any;
    if (!c || !c.active) throw new BizError('Customer not found.', 'NOT_FOUND', 404);
    const bal = customerBalance(db, id);
    if (bal > 0) throw new BizError(`${c.name} still owes ${bal.toLocaleString('en-US')} IQD. Take the payment or cancel the sale first.`);
    const used = (db.prepare('SELECT (SELECT COUNT(*) FROM sales WHERE customer_id=?) + (SELECT COUNT(*) FROM payments WHERE customer_id=?) n').get(id, id) as any).n;
    if (used === 0) {
      db.prepare('DELETE FROM reminders WHERE customer_id=?').run(id);
      db.prepare('DELETE FROM customers WHERE id=?').run(id);
      audit(db, a, 'CUSTOMER_DELETE', 'customer', id, { before: c });
      return { deleted: true };
    }
    // Has history: hide her but keep every sale and payment for the reports.
    db.prepare('UPDATE customers SET active=0 WHERE id=?').run(id);
    db.prepare("UPDATE reminders SET status='cancelled', closed_at=? WHERE customer_id=? AND status IN ('pending','sent')").run(nowIso(), id);
    audit(db, a, 'CUSTOMER_ARCHIVE', 'customer', id, { name: c.name, phone: c.phone });
    return { archived: true };
  })();
}
