import { useState } from 'react';
import { Plus } from 'lucide-react';
import { api, Badge, Card, DateRange, dmy, Empty, Field, iqd, Modal, monthStart, PageHead, todayStr, useLoad, useToast } from '../lib';
import { useI18n } from '../i18n';
import { useCan, useSession } from '../App';

function ExpenseForm({ onSaved }: { onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const { s } = useSession();
  const staff = useLoad(() => api.get('/staff'), []);
  const [f, setF] = useState<any>({ date: todayStr(), category: s.settings.expense_categories[0], amount: '', description: '', staff_id: '', method: 'cash' });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post('/expenses', { ...f, amount: Number(f.amount), staff_id: f.staff_id || null }); toast(t('saved')); onSaved(); } catch (err: any) { toast(err.message, 'err'); }
  };
  return <form onSubmit={save}>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
      <Field label={t('date')}><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label={t('category')}><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{s.settings.expense_categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label={t('amount') + ' (' + t('iqd') + ')'} hint={t('money_note')}><input className="input" inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, '') })} required /></Field>
      <Field label={t('method')}><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{s.settings.payment_methods.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
    </div>
    {f.category === 'Salaries' && <Field label={t('for_staff')}><select className="input" value={f.staff_id} onChange={(e) => setF({ ...f, staff_id: e.target.value })}><option value="">—</option>{(staff.data ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
    <Field label={t('description')}><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
    <button className="btn w-full">{t('save')}</button>
  </form>;
}

export default function Expenses() {
  const { t } = useI18n();
  const can = useCan();
  const toast = useToast();
  const [r, setR] = useState({ from: monthStart(), to: todayStr() });
  const { data, reload } = useLoad(() => api.get(`/expenses?from=${r.from}&to=${r.to}`), [r.from, r.to]);
  const [adding, setAdding] = useState(false);
  const ok = (data ?? []).filter((e: any) => e.status === 'ok');
  const byCat = new Map<string, number>();
  ok.forEach((e: any) => byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amount));
  const doVoid = async (id: number) => {
    const reason = window.prompt(t('void_reason'));
    if (!reason) return;
    try { await api.post(`/expenses/${id}/void`, { reason }); reload(); } catch (e: any) { toast(e.message, 'err'); }
  };
  return <div className="space-y-5">
    <PageHead title={t('expenses')} right={<><DateRange from={r.from} to={r.to} onChange={(from, to) => setR({ from, to })} /><button className="btn" onClick={() => setAdding(true)}><Plus size={16} />{t('add_expense')}</button></>} />
    <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
      <div className="card !p-4 !bg-[#fbeef0]"><div className="text-xs text-stone-500">{t('total')}</div><div className="text-xl font-bold tabular-nums">{iqd(ok.reduce((a: number, e: any) => a + e.amount, 0))}</div></div>
      {[...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, v]) => <div key={c} className="card !p-4"><div className="text-xs text-stone-500 truncate">{c}</div><div className="text-xl font-bold tabular-nums">{iqd(v)}</div></div>)}
    </div>
    <Card>
      <div className="scroll-x"><table className="tbl">
        <thead><tr><th>{t('date')}</th><th>{t('category')}</th><th>{t('description')}</th><th className="num">{t('amount')}</th><th>{t('method')}</th><th>{t('by')}</th><th></th></tr></thead>
        <tbody>{(data ?? []).map((e: any) => <tr key={e.id} className={e.status === 'void' ? 'opacity-50' : ''}>
          <td>{dmy(e.date)}</td><td><Badge tone="gold">{e.category}</Badge></td><td>{e.description}{e.staff_name ? ` (${e.staff_name})` : ''}{e.status === 'void' && <div className="text-xs text-rose-600">{t('voided')}: {e.void_reason}</div>}</td>
          <td className="num font-semibold">{iqd(e.amount)}</td><td>{t(e.method)}</td><td>{e.user_name}</td>
          <td className="text-end">{e.status === 'ok' && can('expenses.void') && <button className="text-xs text-rose-600" onClick={() => doVoid(e.id)}>{t('cancel_expense')}</button>}</td></tr>)}</tbody>
      </table>{data && data.length === 0 && <Empty text={t('none')} />}</div>
    </Card>
    {adding && <Modal title={t('add_expense')} onClose={() => setAdding(false)}><ExpenseForm onSaved={() => { setAdding(false); reload(); }} /></Modal>}
  </div>;
}
