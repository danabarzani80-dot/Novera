import { useState } from 'react';
import { Plus } from 'lucide-react';
import { api, Badge, Card, DateRange, dmy, Empty, iqd, Modal, PageHead, todayStr, useLoad, useToast } from '../lib';
import { useI18n } from '../i18n';
import { go, useCan } from '../App';

function SaleView({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { t } = useI18n();
  const can = useCan();
  const toast = useToast();
  const { data: s } = useLoad(() => api.get('/sales/' + id), [id]);
  if (!s) return <Modal title={t('loading')} onClose={onClose}><Empty text={t('loading')} /></Modal>;
  const paid = s.payments.filter((p: any) => p.status === 'ok').reduce((a: number, p: any) => a + p.amount, 0);
  const doVoid = async () => {
    const reason = window.prompt(t('void_reason'));
    if (!reason) return;
    try { await api.post(`/sales/${id}/void`, { reason }); toast(t('voided')); onChanged(); onClose(); } catch (e: any) { toast(e.message, 'err'); }
  };
  return <Modal title={`${s.number}`} onClose={onClose} wide>
    <div className="flex flex-wrap justify-between gap-2 text-sm mb-4">
      <div><div>{s.customer || t('walk_in')}</div><div className="text-stone-500">{dmy(s.date)} · {t('by')} {s.user_name}</div></div>
      {s.status === 'void' ? <div className="text-end"><Badge tone="rose">{t('voided')}</Badge><div className="text-xs text-stone-500 mt-1">{s.void_reason}</div></div> : <Badge tone="green">{t('completed')}</Badge>}
    </div>
    <div className="scroll-x"><table className="tbl"><thead><tr><th>{t('items')}</th><th>{t('done_by')}</th><th className="num">{t('qty')}</th><th className="num">{t('price')}</th><th className="num">{t('total')}</th></tr></thead>
      <tbody>{s.items.map((i: any) => <tr key={i.id}><td>{i.name}</td><td>{i.staff_name ?? '–'}</td><td className="num">{i.qty}</td><td className="num">{iqd(i.price)}</td><td className="num">{iqd(i.total)}</td></tr>)}</tbody></table></div>
    <div className="mt-4 ms-auto max-w-xs text-sm space-y-1">
      <div className="flex justify-between"><span>{t('subtotal')}</span><span className="tabular-nums">{iqd(s.subtotal)}</span></div>
      <div className="flex justify-between"><span>{t('discount')}</span><span className="tabular-nums">{iqd(s.discount)}</span></div>
      <div className="flex justify-between font-bold"><span>{t('total')}</span><span className="tabular-nums">{iqd(s.total)}</span></div>
      <div className="flex justify-between"><span>{t('paid_now')}</span><span className="tabular-nums">{iqd(paid)}</span></div>
      {s.cost !== undefined && <div className="flex justify-between text-stone-500"><span>{t('cogs')}</span><span className="tabular-nums">{iqd(s.cost)}</span></div>}
    </div>
    {s.note && <p className="text-sm text-stone-500 mt-3">{s.note}</p>}
    {s.status === 'completed' && can('sales.void') && <button className="btn btn-danger mt-5" onClick={doVoid}>{t('void')}</button>}
  </Modal>;
}

export default function Sales() {
  const { t } = useI18n();
  const [r, setR] = useState({ from: todayStr(), to: todayStr() });
  const { data, reload } = useLoad(() => api.get(`/sales?from=${r.from}&to=${r.to}`), [r.from, r.to]);
  const [open, setOpen] = useState<number | null>(null);
  const ok = (data ?? []).filter((s: any) => s.status === 'completed');
  return <div>
    <PageHead title={t('sales')} right={<><DateRange from={r.from} to={r.to} onChange={(from, to) => setR({ from, to })} /><button className="btn" onClick={() => go('new-sale')}><Plus size={16} />{t('new_sale')}</button></>} />
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
      <div className="card !p-4"><div className="text-xs text-stone-500">{t('visits')}</div><div className="text-xl font-bold">{ok.length}</div></div>
      <div className="card !p-4"><div className="text-xs text-stone-500">{t('revenue')}</div><div className="text-xl font-bold tabular-nums">{iqd(ok.reduce((a: number, s: any) => a + s.total, 0))}</div></div>
      <div className="card !p-4"><div className="text-xs text-stone-500">{t('cash_collected')}</div><div className="text-xl font-bold tabular-nums">{iqd(ok.reduce((a: number, s: any) => a + s.paid, 0))}</div></div>
    </div>
    <Card>
      <div className="scroll-x"><table className="tbl">
        <thead><tr><th>{t('number')}</th><th>{t('date')}</th><th>{t('customer')}</th><th>{t('items')}</th><th className="num">{t('total')}</th><th className="num">{t('paid_now')}</th><th>{t('status')}</th></tr></thead>
        <tbody>{(data ?? []).map((s: any) => <tr key={s.id} className={`cursor-pointer hover:bg-[#fdf9f1] ${s.status === 'void' ? 'opacity-60' : ''}`} onClick={() => setOpen(s.id)}>
          <td className="text-xs">{s.number}</td><td>{dmy(s.date)}</td><td>{s.customer || t('walk_in')}</td><td className="max-w-[18rem] truncate">{s.items}</td>
          <td className="num font-semibold">{iqd(s.total)}</td><td className={`num ${s.paid < s.total && s.status === 'completed' ? 'text-rose-700' : ''}`}>{iqd(s.paid)}</td>
          <td>{s.status === 'void' ? <Badge tone="rose">{t('voided')}</Badge> : <Badge tone="green">{t('completed')}</Badge>}</td></tr>)}</tbody>
      </table>{data && data.length === 0 && <Empty text={t('none')} />}</div>
    </Card>
    {open && <SaleView id={open} onClose={() => setOpen(null)} onChanged={reload} />}
  </div>;
}
