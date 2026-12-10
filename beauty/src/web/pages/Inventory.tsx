import { useState } from 'react';
import { ClipboardCheck, PackagePlus, Plus, Trash2 } from 'lucide-react';
import { api, Badge, Card, dmy, Empty, Field, iqd, Modal, PageHead, todayStr, useLoad, useToast } from '../lib';
import { useI18n } from '../i18n';
import { useCan } from '../App';

function ProductForm({ initial, onSaved }: { initial?: any; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [f, setF] = useState<any>(initial ?? { name: '', category: '', unit: 'pcs', cost: '', price: '', reorder_level: '', expiry_date: '', sellable: 1, opening_stock: '' });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await (f.id ? api.put('/products/' + f.id, f) : api.post('/products', f)); toast(t('saved')); onSaved(); } catch (err: any) { toast(err.message, 'err'); }
  };
  return <form onSubmit={save}>
    <Field label={t('name')}><input className="input" value={f.name} onChange={set('name')} required /></Field>
    <div className="flex gap-4 mb-3 text-sm">
      <label className="flex items-center gap-2"><input type="radio" checked={!!f.sellable} onChange={() => setF({ ...f, sellable: 1 })} />{t('for_sale')}</label>
      <label className="flex items-center gap-2"><input type="radio" checked={!f.sellable} onChange={() => setF({ ...f, sellable: 0 })} />{t('use_only')}</label>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3">
      <Field label={t('category')}><input className="input" value={f.category ?? ''} onChange={set('category')} /></Field>
      <Field label={t('unit')}><input className="input" value={f.unit} onChange={set('unit')} placeholder="pcs, ml, g" /></Field>
      <Field label={t('cost')}><input className="input" inputMode="numeric" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value.replace(/\D/g, '') })} /></Field>
      {!!f.sellable && <Field label={t('price')}><input className="input" inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/\D/g, '') })} /></Field>}
      <Field label={t('reorder')}><input className="input" inputMode="decimal" value={f.reorder_level} onChange={set('reorder_level')} /></Field>
      <Field label={t('expiry')}><input type="date" className="input" value={f.expiry_date ?? ''} onChange={set('expiry_date')} /></Field>
      {!f.id && <Field label={t('opening_stock')}><input className="input" inputMode="decimal" value={f.opening_stock} onChange={set('opening_stock')} /></Field>}
    </div>
    <button className="btn w-full">{t('save')}</button>
  </form>;
}

function Receive({ products, onDone }: { products: any[]; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const suppliers = useLoad(() => api.get('/suppliers'), []);
  const [f, setF] = useState<any>({ supplier_id: '', supplier_name: '', invoice_no: '', date: todayStr(), items: [{ product_id: '', qty: '', cost: '', expiry_date: '' }] });
  const total = f.items.reduce((a: number, i: any) => a + (Number(i.qty) || 0) * (Number(i.cost) || 0), 0);
  const upd = (i: number, k: string, v: string) => setF({ ...f, items: f.items.map((x: any, j: number) => (j === i ? { ...x, [k]: v } : x)) });
  const save = async () => {
    try { await api.post('/purchases', { ...f, items: f.items.filter((i: any) => i.product_id) }); toast(t('saved')); onDone(); } catch (e: any) { toast(e.message, 'err'); }
  };
  return <div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-3">
      <Field label={t('supplier')}><select className="input" value={f.supplier_id} onChange={(e) => setF({ ...f, supplier_id: e.target.value })}><option value="">+ {t('add')}</option>{(suppliers.data ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      {!f.supplier_id && <Field label={t('name')}><input className="input" value={f.supplier_name} onChange={(e) => setF({ ...f, supplier_name: e.target.value })} /></Field>}
      <Field label={t('invoice_no')}><input className="input" value={f.invoice_no} onChange={(e) => setF({ ...f, invoice_no: e.target.value })} /></Field>
      <Field label={t('date')}><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
    </div>
    {f.items.map((it: any, i: number) => <div key={i} className="grid grid-cols-12 gap-2 mb-2 items-end">
      <div className="col-span-12 sm:col-span-5"><select className="input" value={it.product_id} onChange={(e) => upd(i, 'product_id', e.target.value)} aria-label={t('product')}><option value="">{t('product')}…</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <input className="input col-span-3 sm:col-span-2" inputMode="decimal" placeholder={t('qty')} value={it.qty} onChange={(e) => upd(i, 'qty', e.target.value)} />
      <input className="input col-span-4 sm:col-span-2" inputMode="numeric" placeholder={t('cost')} value={it.cost} onChange={(e) => upd(i, 'cost', e.target.value.replace(/\D/g, ''))} />
      <input type="date" className="input col-span-4 sm:col-span-2" value={it.expiry_date} onChange={(e) => upd(i, 'expiry_date', e.target.value)} aria-label={t('expiry')} />
      <button className="btn-ghost col-span-1 !px-2" onClick={() => setF({ ...f, items: f.items.filter((_: any, j: number) => j !== i) })} aria-label="Remove"><Trash2 size={15} /></button>
    </div>)}
    <button className="btn-ghost mb-4" onClick={() => setF({ ...f, items: [...f.items, { product_id: '', qty: '', cost: '', expiry_date: '' }] })}><Plus size={15} />{t('add_product')}</button>
    <div className="flex items-center justify-between"><b>{t('total')}: {iqd(total)} {t('iqd')}</b><button className="btn" onClick={save}>{t('save')}</button></div>
  </div>;
}

function Count({ product, onDone }: { product: any; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [counted, setCounted] = useState(String(product.stock));
  const [reason, setReason] = useState('');
  const moves = useLoad(() => api.get(`/products/${product.id}/moves`), [product.id]);
  const save = async () => { try { await api.post('/stock/adjust', { product_id: product.id, counted: Number(counted), reason }); toast(t('saved')); onDone(); } catch (e: any) { toast(e.message, 'err'); } };
  return <div>
    <p className="text-sm mb-3">{t('stock')}: <b>{product.stock} {product.unit}</b></p>
    <div className="grid grid-cols-2 gap-3"><Field label={t('counted')}><input className="input" inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} /></Field>
      <Field label={t('reason')}><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
    <button className="btn w-full mb-5" onClick={save}>{t('save')}</button>
    <h4 className="font-semibold text-sm mb-2">{t('moves')}</h4>
    <div className="scroll-x max-h-64 overflow-y-auto"><table className="tbl"><thead><tr><th>{t('date')}</th><th>{t('action')}</th><th className="num">{t('qty')}</th><th>{t('by')}</th></tr></thead>
      <tbody>{(moves.data ?? []).map((m: any) => <tr key={m.id}><td>{dmy(m.created_at)}</td><td>{m.reason}{m.ref ? ' · ' + m.ref : ''}{m.note ? ' · ' + m.note : ''}</td><td className={`num ${m.qty < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{m.qty > 0 ? '+' : ''}{m.qty}</td><td>{m.user_name}</td></tr>)}</tbody></table></div>
  </div>;
}

export default function Inventory() {
  const { t } = useI18n();
  const can = useCan();
  const toast = useToast();
  const edit = can('inventory.edit');
  const { data, reload } = useLoad(() => api.get('/products'), []);
  const purchases = useLoad(() => (edit ? api.get('/purchases') : Promise.resolve([])), []);
  const [form, setForm] = useState<any | null>(null);
  const [receive, setReceive] = useState(false);
  const [count, setCount] = useState<any | null>(null);
  const [q, setQ] = useState('');
  const list = (data ?? []).filter((p: any) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  const value = (data ?? []).reduce((a: number, p: any) => a + (p.value ?? 0), 0);
  const archive = async (p: any) => { if (!window.confirm(t('confirm_archive'))) return; try { await api.del('/products/' + p.id); reload(); } catch (e: any) { toast(e.message, 'err'); } };
  return <div className="space-y-5">
    <PageHead title={t('inventory')} sub={edit ? `${t('stock_value')}: ${iqd(value)} ${t('iqd')}` : undefined}
      right={edit && <><button className="btn-ghost" onClick={() => setReceive(true)}><PackagePlus size={16} />{t('receive')}</button><button className="btn" onClick={() => setForm({})}><Plus size={16} />{t('add')}</button></>} />
    <Card>
      <input className="input mb-4 max-w-sm" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="scroll-x"><table className="tbl">
        <thead><tr><th>{t('product')}</th><th>{t('category')}</th><th className="num">{t('stock')}</th>{edit && <th className="num">{t('cost')}</th>}<th className="num">{t('price')}</th><th>{t('expiry')}</th>{edit && <th className="num">{t('value')}</th>}<th></th></tr></thead>
        <tbody>{list.map((p: any) => <tr key={p.id}>
          <td className="font-medium">{p.name} {!p.sellable && <Badge>{t('use_only')}</Badge>}</td><td>{p.category}</td>
          <td className={`num ${p.stock <= p.reorder_level ? 'text-rose-700 font-semibold' : ''}`}>{p.stock} {p.unit}</td>
          {edit && <td className="num">{iqd(p.cost)}</td>}<td className="num">{p.sellable ? iqd(p.price) : '–'}</td><td>{dmy(p.expiry_date)}</td>{edit && <td className="num">{iqd(p.value)}</td>}
          <td className="text-end whitespace-nowrap">{can('records.edit') && <><button className="text-xs text-[#8a6a1f] font-semibold me-3" onClick={() => setCount(p)}><ClipboardCheck size={14} className="inline" /> {t('count')}</button>
            <button className="text-xs text-[#8a6a1f] font-semibold me-3" onClick={() => setForm(p)}>{t('edit')}</button><button className="text-xs text-stone-400 hover:text-rose-600" onClick={() => archive(p)}>{t('archive')}</button></>}</td></tr>)}</tbody>
      </table>{data && list.length === 0 && <Empty text={t('none')} />}</div>
    </Card>
    {edit && <Card title={t('purchases')}>
      <div className="scroll-x"><table className="tbl"><thead><tr><th>{t('date')}</th><th>{t('supplier')}</th><th>{t('invoice_no')}</th><th>{t('items')}</th><th className="num">{t('total')}</th><th>{t('by')}</th></tr></thead>
        <tbody>{(purchases.data ?? []).map((p: any) => <tr key={p.id}><td>{dmy(p.date)}</td><td>{p.supplier ?? '—'}</td><td>{p.invoice_no}</td><td className="max-w-[20rem] truncate">{p.items}</td><td className="num">{iqd(p.total)}</td><td>{p.user_name}</td></tr>)}</tbody></table>
        {purchases.data && purchases.data.length === 0 && <Empty text={t('none')} />}</div>
    </Card>}
    {form && <Modal title={form.id ? t('edit') : t('add')} onClose={() => setForm(null)}><ProductForm initial={form.id ? form : undefined} onSaved={() => { setForm(null); reload(); }} /></Modal>}
    {receive && <Modal title={t('receive')} onClose={() => setReceive(false)} wide><Receive products={data ?? []} onDone={() => { setReceive(false); reload(); purchases.reload(); }} /></Modal>}
    {count && <Modal title={`${t('count')} · ${count.name}`} onClose={() => setCount(null)}><Count product={count} onDone={() => { setCount(null); reload(); }} /></Modal>}
  </div>;
}
