import { useMemo, useState } from 'react';
import { Minus, Plus, Trash2, UserPlus } from 'lucide-react';
import { api, Card, dmy, Field, iqd, Modal, PageHead, todayStr, useLoad, useToast } from '../lib';
import { useI18n } from '../i18n';
import { useCan, useSession } from '../App';
import { CustomerForm } from './Customers';

type Line = { key: string; kind: 'service' | 'product'; ref_id: number; name: string; price: number; list: number; qty: number; staff_id: number | null; max?: number };

const addDaysStr = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export default function NewSale() {
  const { t } = useI18n();
  const toast = useToast();
  const can = useCan();
  const { s } = useSession();
  const step = s.settings.note_step;
  const services = useLoad(() => api.get('/services'), []);
  const products = useLoad(() => api.get('/products'), []);
  const staff = useLoad(() => api.get('/staff'), []);
  const customers = useLoad(() => api.get('/customers'), []);
  const [lines, setLines] = useState<Line[]>([]);
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [discount, setDiscount] = useState('');
  const [paid, setPaid] = useState<string | null>(null);
  const [method, setMethod] = useState('cash');
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState('');
  const [nextDays, setNextDays] = useState(String(s.settings.reminder_days ?? 20));
  const [busy, setBusy] = useState(false);
  const [newCust, setNewCust] = useState(false);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'service' | 'product'>('service');

  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const disc = Number(discount) || 0;
  const total = Math.max(0, subtotal - disc);
  const paidNum = paid === null ? total : Number(paid) || 0;
  const left = total - paidNum;
  const stepBad = (n: number) => n % step !== 0;

  const add = (kind: 'service' | 'product', x: any) => setLines((ls) => {
    const ex = ls.find((l) => l.kind === kind && l.ref_id === x.id && kind === 'product');
    if (ex) return ls.map((l) => (l === ex ? { ...l, qty: Math.min(l.qty + 1, l.max ?? 999) } : l));
    return [...ls, { key: kind + x.id + Math.random(), kind, ref_id: x.id, name: x.name, price: x.price, list: x.price, qty: 1, staff_id: null, max: kind === 'product' ? x.stock : undefined }];
  });
  const upd = (k: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...p } : l)));
  const list = useMemo(() => {
    const src = tab === 'service' ? services.data ?? [] : (products.data ?? []).filter((p: any) => p.sellable);
    const qq = q.trim().toLowerCase();
    return src.filter((x: any) => !qq || x.name.toLowerCase().includes(qq) || (x.category ?? '').toLowerCase().includes(qq));
  }, [tab, services.data, products.data, q]);

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post('/sales', { customer_id: customerId || null, date, discount: disc, paid: paidNum, method, note,
        items: lines.map((l) => ({ kind: l.kind, ref_id: l.ref_id, qty: l.qty, staff_id: l.staff_id, ...(l.price !== l.list ? { price: l.price } : {}) })),
        next_visit_days: customerId ? Number(nextDays) || 0 : null });
      toast(`${t('sale_done')} · ${r.number}${r.reminder ? ` · ${t('reminder_on')} ${dmy(r.reminder.due_date)}` : ''}`);
      setLines([]); setDiscount(''); setPaid(null); setNote(''); setCustomerId(''); setNextDays(String(s.settings.reminder_days ?? 20));
      products.reload(); customers.reload();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return <div>
    <PageHead title={t('new_sale')} sub={t('money_note')} />
    <div className="grid gap-5 grid-cols-1 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <div className="flex flex-wrap gap-2 mb-3">
          <div className="inline-flex rounded-xl bg-[#f3ebdd] p-1">
            {(['service', 'product'] as const).map((k) => <button key={k} onClick={() => setTab(k)} className={`px-4 py-1.5 rounded-lg text-sm font-semibold ${tab === k ? 'bg-white shadow-sm' : 'text-stone-500'}`}>{t(k === 'service' ? 'services' : 'inventory')}</button>)}
          </div>
          <input className="input flex-1 min-w-[10rem]" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="grid gap-2 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 max-h-[60vh] overflow-y-auto">
          {list.map((x: any) => <button key={x.id} disabled={tab === 'product' && x.stock <= 0} onClick={() => add(tab, x)}
            className="text-start rounded-xl border border-[#efe6d6] hover:border-[#c9a24f] hover:bg-[#fdf9f1] p-3 disabled:opacity-40">
            <div className="font-medium text-sm leading-snug">{x.name}</div>
            <div className="flex justify-between mt-1 text-xs text-stone-500"><span>{x.category || ''}{tab === 'product' ? ` · ${x.stock} ${t('in_stock')}` : ''}</span><b className="text-stone-800 tabular-nums">{iqd(x.price)}</b></div>
          </button>)}
          {list.length === 0 && <div className="text-sm text-stone-400 p-4">{t('none')}</div>}
        </div>
      </Card>
      <Card className="lg:col-span-2">
        <Field label={t('customer')}>
          <div className="flex gap-2">
            <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : '')}>
              <option value="">{t('walk_in')}</option>
              {(customers.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ' · ' + c.phone : ''}{c.balance > 0 ? ` (${t('balance')} ${iqd(c.balance)})` : ''}</option>)}
            </select>
            <button className="btn-ghost !px-3" onClick={() => setNewCust(true)} title={t('new_customer')} aria-label={t('new_customer')}><UserPlus size={16} /></button>
          </div>
        </Field>
        {lines.length === 0 ? <div className="text-sm text-stone-400 text-center py-8">{t('empty_cart')}</div> :
          <ul className="space-y-3 mb-4">{lines.map((l) => <li key={l.key} className="rounded-xl border border-[#efe6d6] p-3">
            <div className="flex items-start gap-2"><div className="flex-1 font-medium text-sm">{l.name}</div>
              <button className="text-stone-400 hover:text-rose-600" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Remove"><Trash2 size={15} /></button></div>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {l.kind === 'product' && <div className="flex items-center gap-1">
                <button className="btn-ghost !p-1.5" onClick={() => upd(l.key, { qty: Math.max(1, l.qty - 1) })} aria-label="-"><Minus size={14} /></button>
                <span className="w-8 text-center tabular-nums">{l.qty}</span>
                <button className="btn-ghost !p-1.5" onClick={() => upd(l.key, { qty: Math.min(l.max ?? 999, l.qty + 1) })} aria-label="+"><Plus size={14} /></button></div>}
              <input className={`input !w-28 !py-1 tabular-nums ${stepBad(l.price) ? '!border-rose-400' : ''}`} inputMode="numeric" value={l.price} disabled={!can('sales.price')}
                onChange={(e) => upd(l.key, { price: Number(e.target.value.replace(/\D/g, '')) || 0 })} aria-label={t('price')} />
              {l.kind === 'service' && <select className="input !w-auto !py-1 flex-1 min-w-[8rem]" value={l.staff_id ?? ''} onChange={(e) => upd(l.key, { staff_id: e.target.value ? Number(e.target.value) : null })} aria-label={t('done_by')}>
                <option value="">{t('done_by')}…</option>{(staff.data ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
              <b className="ms-auto tabular-nums text-sm">{iqd(l.price * l.qty)}</b>
            </div>
          </li>)}</ul>}
        <div className="space-y-2 text-sm border-t border-[#efe6d6] pt-3">
          <div className="flex justify-between"><span>{t('subtotal')}</span><b className="tabular-nums">{iqd(subtotal)}</b></div>
          <div className="flex justify-between items-center gap-3"><span>{t('discount')}</span><input className={`input !w-32 !py-1 text-end tabular-nums ${stepBad(disc) ? '!border-rose-400' : ''}`} inputMode="numeric" value={discount} placeholder="0" onChange={(e) => setDiscount(e.target.value.replace(/\D/g, ''))} /></div>
          <div className="flex justify-between text-lg font-bold"><span>{t('total')}</span><span className="tabular-nums">{iqd(total)} {t('iqd')}</span></div>
          <div className="flex justify-between items-center gap-3"><span>{t('paid_now')}</span><input className={`input !w-32 !py-1 text-end tabular-nums ${stepBad(paidNum) || paidNum > total ? '!border-rose-400' : ''}`} inputMode="numeric" value={paid ?? String(total)} onChange={(e) => setPaid(e.target.value.replace(/\D/g, ''))} /></div>
          {left > 0 && <div className="flex justify-between text-rose-700"><span>{t('remaining')}</span><b className="tabular-nums">{iqd(left)}</b></div>}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <select className="input" value={method} onChange={(e) => setMethod(e.target.value)} aria-label={t('method')}>{s.settings.payment_methods.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select>
            <input type="date" className="input" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} aria-label={t('date')} />
          </div>
          {customerId && lines.some((l) => l.kind === 'service') && <div className="flex justify-between items-center gap-3">
            <span>{t('next_visit')}<span className="block text-[11px] text-stone-400">{t('next_visit_hint')}{Number(nextDays) > 0 ? ` · ${t('reminder_on')} ${dmy(addDaysStr(date, Number(nextDays)))}` : ''}</span></span>
            <input className="input !w-24 !py-1 text-end tabular-nums" inputMode="numeric" value={nextDays} onChange={(e) => setNextDays(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-label={t('next_visit')} />
          </div>}
          <input className="input" placeholder={t('notes')} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn w-full !py-3 mt-1" disabled={busy || lines.length === 0 || Number(nextDays) > 365 || stepBad(disc) || stepBad(paidNum) || paidNum > total || (left > 0 && !customerId)} onClick={submit}>{t('complete_sale')} · {iqd(total)}</button>
          {left > 0 && !customerId && <p className="text-xs text-rose-600">{t('choose_customer')}</p>}
        </div>
      </Card>
    </div>
    {newCust && <Modal title={t('new_customer')} onClose={() => setNewCust(false)}>
      <CustomerForm onSaved={async (id, ids) => {
        setNewCust(false); await customers.reload(); setCustomerId(id);
        // Put the services picked for the new customer straight into the sale.
        for (const sid of ids) { const sv = (services.data ?? []).find((x: any) => x.id === sid); if (sv) add('service', sv); }
      }} />
    </Modal>}
  </div>;
}
