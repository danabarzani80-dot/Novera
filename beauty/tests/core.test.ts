import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db';
import * as core from '../src/server/core';

let passed = 0;
const test = (name: string, fn: () => void) => { try { fn(); passed++; console.log('  ok -', name); } catch (e) { console.error('  FAIL -', name); throw e; } };
const owner: core.Actor = { id: 1, name: 'Owner', role: 'owner' };
const recep: core.Actor = { id: 2, name: 'Reception', role: 'receptionist' };

function fresh() {
  const db = openDatabase(':memory:');
  db.prepare("INSERT INTO users (name,username,password_hash,role,created_at) VALUES ('Owner','owner','x','owner','')").run();
  db.prepare("INSERT INTO users (name,username,password_hash,role,created_at) VALUES ('Reception','rec','x','receptionist','')").run();
  const gel = core.saveProduct(db, owner, { name: 'Laser gel', unit: 'ml', cost: 50, sellable: false, opening_stock: 1000, reorder_level: 100 }).id;
  const cream = core.saveProduct(db, owner, { name: 'Face cream', cost: 6000, price: 10000, opening_stock: 5, reorder_level: 2 }).id;
  const laser = Number(db.prepare("INSERT INTO services (name,category,price,created_at) VALUES ('Laser full body','Laser',50000,'')").run().lastInsertRowid);
  db.prepare('INSERT INTO service_products VALUES (?,?,?)').run(laser, gel, 20);
  const staff = Number(db.prepare("INSERT INTO staff (name,salary,created_at) VALUES ('Azar',500000,'')").run().lastInsertRowid);
  const cust = core.saveCustomer(db, recep, { name: 'Sara', phone: '0750' }).id;
  return { db, gel, cream, laser, staff, cust };
}

test('sale: totals, discount, cost of consumables and products, stock goes down', () => {
  const { db, gel, cream, laser, staff, cust } = fresh();
  const s = core.createSale(db, recep, { customer_id: cust, items: [{ kind: 'service', ref_id: laser, staff_id: staff }, { kind: 'product', ref_id: cream, qty: 2 }], discount: 5000, paid: 60000 });
  assert.equal(s.total, 65000);
  assert.equal(s.balance, 5000);
  const row = db.prepare('SELECT * FROM sales WHERE id=?').get(s.id) as any;
  assert.equal(row.cost, 20 * 50 + 2 * 6000);
  assert.equal((db.prepare('SELECT stock FROM products WHERE id=?').get(gel) as any).stock, 980);
  assert.equal((db.prepare('SELECT stock FROM products WHERE id=?').get(cream) as any).stock, 3);
  assert.equal(core.customerBalance(db, cust), 5000);
});

test('money rules: 250 IQD steps, no overpaying, unpaid needs a customer, receptionist cannot change price', () => {
  const { db, laser, cust } = fresh();
  assert.throws(() => core.createSale(db, recep, { items: [{ kind: 'service', ref_id: laser }], discount: 100 }), /steps of 250/);
  assert.throws(() => core.createSale(db, recep, { items: [{ kind: 'service', ref_id: laser }], paid: 60000 }), /more than the total/);
  assert.throws(() => core.createSale(db, recep, { items: [{ kind: 'service', ref_id: laser }], paid: 10000 }), /Choose the customer/);
  assert.throws(() => core.createSale(db, recep, { customer_id: cust, items: [{ kind: 'service', ref_id: laser, price: 40000 }] }), /owner or manager/);
  assert.equal(core.createSale(db, owner, { items: [{ kind: 'service', ref_id: laser, price: 40000 }] }).total, 40000);
});

test('cannot sell more product than in stock; consumables only items cannot be sold', () => {
  const { db, cream, gel } = fresh();
  assert.throws(() => core.createSale(db, recep, { items: [{ kind: 'product', ref_id: cream, qty: 6 }] }), /Not enough/);
  assert.throws(() => core.createSale(db, recep, { items: [{ kind: 'product', ref_id: gel, qty: 1 }] }), /services only/);
});

test('later payment reduces balance; cannot pay more than owed', () => {
  const { db, laser, cust } = fresh();
  core.createSale(db, recep, { customer_id: cust, items: [{ kind: 'service', ref_id: laser }], paid: 20000 });
  assert.throws(() => core.addPayment(db, recep, { customer_id: cust, amount: 40000 }), /owes 30,000/);
  assert.equal(core.addPayment(db, recep, { customer_id: cust, amount: 30000 }).balance, 0);
});

test('void sale: restores stock, cancels its payments, record kept', () => {
  const { db, cream, laser, gel, cust } = fresh();
  const s = core.createSale(db, recep, { customer_id: cust, items: [{ kind: 'service', ref_id: laser }, { kind: 'product', ref_id: cream }] });
  core.voidSale(db, owner, s.id, 'Wrong customer');
  assert.equal((db.prepare('SELECT stock FROM products WHERE id=?').get(cream) as any).stock, 5);
  assert.equal((db.prepare('SELECT stock FROM products WHERE id=?').get(gel) as any).stock, 1000);
  assert.equal((db.prepare("SELECT COUNT(*) c FROM payments WHERE sale_id=? AND status='ok'").get(s.id) as any).c, 0);
  assert.equal(core.customerBalance(db, cust), 0);
  assert.throws(() => db.prepare('DELETE FROM sales WHERE id=?').run(s.id), /cannot be deleted/);
  assert.throws(() => core.voidSale(db, owner, s.id, 'again'), /already cancelled/);
});

test('P&L: revenue, cogs, expenses, stock loss, net profit, cash vs revenue', () => {
  const { db, laser, cream, cust } = fresh();
  const d = core.today();
  core.createSale(db, recep, { customer_id: cust, items: [{ kind: 'service', ref_id: laser }], paid: 30000 });
  core.addExpense(db, owner, { category: 'Rent', amount: 10000, description: 'Rent' });
  core.adjustStock(db, owner, { product_id: cream, counted: 4, reason: 'Broken jar' });
  const p = core.pnl(db, d, d);
  assert.equal(p.revenue, 50000);
  assert.equal(p.cogs, 1000);
  assert.equal(p.cash_collected, 30000);
  assert.equal(p.expenses, 10000);
  assert.equal(p.stock_loss, 6000);
  assert.equal(p.net_profit, 50000 - 1000 - 10000 - 6000);
});

test('purchase: weighted average cost and stock', () => {
  const { db, cream } = fresh();
  core.addPurchase(db, owner, { supplier_name: 'Avi', items: [{ product_id: cream, qty: 5, cost: 8000 }] });
  const p = db.prepare('SELECT stock, cost FROM products WHERE id=?').get(cream) as any;
  assert.equal(p.stock, 10);
  assert.equal(p.cost, 7000);
});

test('audit log cannot be edited or deleted; permissions by role', () => {
  const { db } = fresh();
  assert.throws(() => db.prepare("UPDATE audit_log SET action='x'").run(), /read-only/);
  assert.throws(() => db.prepare('DELETE FROM audit_log').run(), /read-only/);
  assert.equal(core.can('receptionist', 'expenses'), false);
  assert.equal(core.can('receptionist', 'sales'), true);
  assert.equal(core.can('manager', 'sales.void'), false);
  assert.equal(core.can('employee', 'customers'), false);
});

test('only the owner can change or remove saved records', () => {
  for (const p of ['records.edit', 'sales.void', 'payments.void', 'expenses.void'] as const) {
    assert.equal(core.can('owner', p), true, p);
    for (const r of ['manager', 'receptionist', 'employee'] as const) assert.equal(core.can(r, p), false, r + ' ' + p);
  }
  // Others can still add new records.
  assert.equal(core.can('manager', 'services.edit'), true);
  assert.equal(core.can('receptionist', 'customers'), true);
});

test('next-visit reminders: default 20 days, custom days, closed when she comes back, cancelled with the sale', () => {
  const { db, laser, cream, cust } = fresh();
  const a = core.createSale(db, recep, { customer_id: cust, date: '2026-12-01', items: [{ kind: 'service', ref_id: laser }] });
  assert.equal(a.reminder?.due_date, '2026-12-21');
  const r1 = db.prepare('SELECT * FROM reminders WHERE sale_id=?').get(a.id) as any;
  assert.equal(r1.status, 'pending'); assert.equal(r1.services, 'Laser full body');
  const b = core.createSale(db, recep, { customer_id: cust, date: '2026-12-05', items: [{ kind: 'service', ref_id: laser }], next_visit_days: 30 });
  assert.equal(b.reminder?.due_date, '2027-01-04');
  assert.equal((db.prepare('SELECT status FROM reminders WHERE id=?').get(r1.id) as any).status, 'done');
  // Products only, or 0 days: no new reminder. Walk-in: none.
  assert.equal(core.createSale(db, recep, { customer_id: cust, date: '2026-12-06', items: [{ kind: 'product', ref_id: cream }] }).reminder, null);
  assert.equal(core.createSale(db, recep, { items: [{ kind: 'service', ref_id: laser }] }).reminder, null);
  const c = core.createSale(db, recep, { customer_id: cust, date: '2026-12-07', items: [{ kind: 'service', ref_id: laser }], next_visit_days: 0 });
  assert.equal(c.reminder, null);
  assert.throws(() => core.createSale(db, recep, { customer_id: cust, items: [{ kind: 'service', ref_id: laser }], next_visit_days: 400 }), /365/);
  const d = core.createSale(db, recep, { customer_id: cust, date: '2026-11-01', items: [{ kind: 'service', ref_id: laser }], next_visit_days: 10 });
  assert.equal(core.listReminders(db, 'due').length, 1);
  assert.equal(core.remindersDue(db), 1);
  core.voidSale(db, owner, d.id, 'wrong');
  assert.equal((db.prepare('SELECT status FROM reminders WHERE sale_id=?').get(d.id) as any).status, 'cancelled');
  assert.equal(core.remindersDue(db), 0);
});

test('reminders: mark sent, skipping needs a reason, closed ones cannot be changed', () => {
  const { db, laser, cust } = fresh();
  core.createSale(db, recep, { customer_id: cust, date: '2026-01-01', items: [{ kind: 'service', ref_id: laser }] });
  const [r] = core.listReminders(db, 'due') as any[];
  assert.throws(() => core.markReminder(db, recep, r.id, 'skipped', ''), /why/);
  core.markReminder(db, recep, r.id, 'sent');
  assert.equal(core.remindersDue(db), 0);
  assert.equal((core.listReminders(db, 'sent') as any[])[0].status, 'sent');
  assert.throws(() => core.markReminder(db, recep, r.id, 'sent'), /closed/);
});

test('removing a customer: deleted if unused, hidden if she has history, blocked while she owes', () => {
  const { db, laser, cust } = fresh();
  const spare = core.saveCustomer(db, recep, { name: 'Duplicate' }).id;
  assert.deepEqual(core.removeCustomer(db, owner, spare), { deleted: true });
  assert.equal(db.prepare('SELECT 1 FROM customers WHERE id=?').get(spare), undefined);
  const s = core.createSale(db, recep, { customer_id: cust, items: [{ kind: 'service', ref_id: laser }], paid: 25000 });
  assert.throws(() => core.removeCustomer(db, owner, cust), /owes 25,000/);
  core.addPayment(db, recep, { customer_id: cust, amount: 25000 });
  assert.deepEqual(core.removeCustomer(db, owner, cust), { archived: true });
  assert.equal((db.prepare('SELECT active FROM customers WHERE id=?').get(cust) as any).active, 0);
  assert.equal((db.prepare('SELECT status FROM sales WHERE id=?').get(s.id) as any).status, 'completed');
  assert.equal(core.remindersDue(db), 0);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM reminders WHERE status='pending'").get() as any).n, 0);
});

console.log(`${passed} tests passed`);
