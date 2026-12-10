import { useState } from 'react';
import { Plus } from 'lucide-react';
import { api, Badge, Card, dmy, Empty, Field, iqd, Modal, PageHead, todayStr, useLoad, useToast } from '../lib';
import { useI18n } from '../i18n';
import { useCan, useSession } from '../App';

export const serviceIdsOf = (c: any): number[] => { try { const a = JSON.parse(c?.service_ids ?? '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

export function CustomerForm({ initial, onSaved }: { initial?: any; onSaved: (id: number, serviceIds: number[]) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const services = useLoad(() => api.get('/services'), []);
  const [f, setF] = useState<any>(() => ({ ...(initial ?? { name: '', phone: '', gender: 'female', notes: '' }), service_ids: serviceIdsOf(initial) }));
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const toggle = (id: number) => setF({ ...f, service_ids: f.service_ids.includes(id) ? f.service_ids.filter((x: number) => x !== id) : [...f.service_ids, id] });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { id: f.id, name: f.name, phone: f.phone, gender: f.gender, notes: f.notes, service_ids: f.service_ids };
    try { const r = f.id ? await api.put('/customers/' + f.id, body) : await api.post('/customers', body); toast(t('saved')); onSaved(r.id, f.service_ids); } catch (err: any) { toast(err.message, 'err'); }
  };
  return <form onSubmit={save}>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
      <Field label={t('name')}><input className="input" value={f.name} onChange={set('name')} required /></Field>
      <Field label={t('phone')}><input className="input" inputMode="tel" value={f.phone ?? ''} onChange={set('phone')} /></Field>
      <Field label={t('gender')}><select className="input" value={f.gender ?? ''} onChange={set('gender')}><option value="female">{t('female')}</option><option value="male">{t('male')}</option></select></Field>
    </div>
    <Field label={t('cust_services')}>
      <div className="text-[11px] text-stone-400 mb-1.5">{t('cust_services_hint')}</div>
      {(services.data ?? []).length === 0 ? <div className="text-xs text-stone-500">{services.loading ? t('loading') : t('no_services_yet')}</div> :
        <div className="flex flex-wrap gap-1.5">
          {(services.data ?? []).map((sv: any) => { const on = f.service_ids.includes(sv.id); return (
            <button type="button" key={sv.id} onClick={() => toggle(sv.id)}
              className={`px-3 py-1.5 rounded-full text-xs border ${on ? 'bg-gold border-gold text-white' : 'bg-white border-stone-200 text-stone-700 hover:border-gold'}`}>
              {on ? "✓ " : ""}{sv.name}</button>); })}
        </div>}
    </Field>
    <Field label={t('notes')}><textarea className="input min-h-20" value={f.notes ?? ''} onChange={set('notes')} /></Field>
    <button className="btn w-full">{t('save')}</button>
  </form>;
}

function PayForm({ customer, onDone }: { customer: any; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const { s } = useSession();
  const [f, setF] = useState({ amount: String(customer.balance), method: 'cash', date: todayStr(), note: '' });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post('/payments', { ...f, customer_id: customer.id, amount: Number(f.amount) }); toast(t('saved')); onDone(); } catch (err: any) { toast(err.message, 'err'); }
  };
  return <form onSubmit={save}>
    <p className="text-sm mb-3">{t('balance')}: <b className="text-rose-700">{iqd(customer.balance)} {t('iqd')}</b></p>
    <Field label={t('amount')} hint={t('money_note')}><input className="input" inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, '') })} required /></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label={t('method')}><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{s.settings.payment_methods.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
      <Field label={t('date')}><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
    </div>
    <Field label={t('notes')}><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
    <button className="btn w-full">{t('take_payment')}</button>
  </form>;
}

function Profile({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { t } = useI18n();
  const can = useCan();
  const toast = useToast();
  const { data: c, reload } = useLoad(() => api.get('/customers/' + id), [id]);
  const [mode, setMode] = useState<'view' | 'edit' | 'pay'>('view');
  if (!c) return <Modal title={t('loading')} onClose={onClose}><Empty text={t('loading')} /></Modal>;
  const remove = async () => {
    if (!window.confirm(t('confirm_remove_customer'))) return;
    try { const r = await api.del('/customers/' + id); toast(r.deleted ? t('customer_deleted') : t('customer_archived')); onChanged(); onClose(); } catch (e: any) { toast(e.message, 'err'); }
  };
  const voidPay = async (pid: number) => {
    const reason = window.prompt(t('void_reason'));
    if (!reason) return;
    try { await api.post(`/payments/${pid}/void`, { reason }); reload(); onChanged(); } catch (e: any) { toast(e.message, 'err'); }
  };
  return <Modal title={c.name} onClose={onClose} wide>
    {mode === 'edit' ? <CustomerForm initial={c} onSaved={() => { setMode('view'); reload(); onChanged(); }} /> :
     mode === 'pay' ? <PayForm customer={c} onDone={() => { setMode('view'); reload(); onChanged(); }} /> : <>
      <div className="flex flex-wrap gap-2 justify-between items-start mb-4">
        <div className="text-sm text-stone-600 space-y-0.5">
          <div>{c.phone || '–'} · {c.gender ? t(c.gender) : ''}</div>
          <div>{t('since')} {dmy(c.created_at)}</div>
          {serviceIdsOf(c).length > 0 && <div className="flex flex-wrap gap-1 pt-1">{serviceIdsOf(c).map((id) => <Badge key={id}>{c.service_names?.[id] ?? '#' + id}</Badge>)}</div>}
          {c.preferences && <div>{t('preferences')}: {c.preferences}</div>}
          {c.notes && <div className="text-stone-500">{c.notes}</div>}
        </div>
        <div className="text-end"><div className="text-xs text-stone-500">{t('balance')}</div><div className={`text-xl font-bold ${c.balance > 0 ? 'text-rose-700' : ''}`}>{iqd(c.balance)}</div></div>
      </div>
      <div className="flex gap-2 mb-4">
        {can('records.edit') && <button className="btn-ghost" onClick={() => setMode('edit')}>{t('edit')}</button>}
        {can('records.edit') && <button className="btn-ghost !text-rose-600 ms-auto" onClick={remove}>{t('remove_customer')}</button>}
        {c.balance > 0 && can('payments') && <button className="btn" onClick={() => setMode('pay')}>{t('take_payment')}</button>}
      </div>
      <h4 className="font-semibold text-sm mb-2">{t('history')}</h4>
      <div className="scroll-x"><table className="tbl"><thead><tr><th>{t('date')}</th><th>{t('number')}</th><th>{t('items')}</th><th className="num">{t('total')}</th><th>{t('status')}</th></tr></thead>
        <tbody>{c.sales.map((s: any) => <tr key={s.id}><td>{dmy(s.date)}</td><td className="text-xs">{s.number}</td><td className="max-w-[16rem] truncate">{s.items}</td><td className="num">{iqd(s.total)}</td>
          <td>{s.status === 'void' ? <Badge tone="rose">{t('voided')}</Badge> : <Badge tone="green">{t('completed')}</Badge>}</td></tr>)}</tbody></table>
        {c.sales.length === 0 && <Empty text={t('none')} />}</div>
      <h4 className="font-semibold text-sm mt-5 mb-2">{t('payments')}</h4>
      <div className="scroll-x"><table className="tbl"><thead><tr><th>{t('date')}</th><th className="num">{t('amount')}</th><th>{t('method')}</th><th>{t('by')}</th><th></th></tr></thead>
        <tbody>{c.payments.map((p: any) => <tr key={p.id} className={p.status === 'void' ? 'opacity-50 line-through' : ''}><td>{dmy(p.date)}</td><td className="num">{iqd(p.amount)}</td><td>{t(p.method)}</td><td>{p.user_name}</td>
          <td className="text-end">{p.status === 'ok' && can('payments.void') && !p.sale_id && <button className="text-xs text-rose-600" onClick={() => voidPay(p.id)}>{t('cancel')}</button>}</td></tr>)}</tbody></table></div>
    </>}
  </Modal>;
}

export default function Customers() {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const { data, reload } = useLoad(() => api.get('/customers?q=' + encodeURIComponent(q)), [q]);
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  return <div>
    <PageHead title={t('customers')} right={<button className="btn" onClick={() => setAdding(true)}><Plus size={16} />{t('new_customer')}</button>} />
    <Card>
      <input className="input mb-4 max-w-sm" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="scroll-x"><table className="tbl">
        <thead><tr><th>{t('name')}</th><th>{t('phone')}</th><th className="num">{t('visits')}</th><th className="num">{t('spent')}</th><th>{t('last_visit')}</th><th className="num">{t('balance')}</th></tr></thead>
        <tbody>{(data ?? []).map((c: any) => <tr key={c.id} className="cursor-pointer hover:bg-[#fdf9f1]" onClick={() => setOpen(c.id)}>
          <td className="font-medium">{c.name}</td><td>{c.phone}</td><td className="num">{c.visits}</td><td className="num">{iqd(c.spent)}</td><td>{dmy(c.last_visit)}</td>
          <td className={`num ${c.balance > 0 ? 'text-rose-700 font-semibold' : 'text-stone-400'}`}>{iqd(c.balance)}</td></tr>)}</tbody>
      </table>{data && data.length === 0 && <Empty text={t('none')} />}</div>
    </Card>
    {adding && <Modal title={t('new_customer')} onClose={() => setAdding(false)}><CustomerForm onSaved={() => { setAdding(false); reload(); }} /></Modal>}
    {open && <Profile id={open} onClose={() => setOpen(null)} onChanged={reload} />}
  </div>;
}
