import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, Card, Empty, Field, iqd, Modal, PageHead, useLoad, useToast } from '../lib';
import { useI18n } from '../i18n';
import { useCan, useSession } from '../App';

function ServiceForm({ initial, products, onSaved }: { initial?: any; products: any[]; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const { s } = useSession();
  const [f, setF] = useState<any>(initial ? { ...initial, uses: initial.uses.map((u: any) => ({ product_id: u.product_id, qty: u.qty })) } : { name: '', category: s.settings.service_categories[0] ?? '', price: '', duration_min: '', description: '', uses: [] });
  const cost = f.uses.reduce((a: number, u: any) => a + (Number(u.qty) || 0) * ((products.find((p) => p.id === Number(u.product_id))?.cost) ?? 0), 0);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await (f.id ? api.put('/services/' + f.id, f) : api.post('/services', f)); toast(t('saved')); onSaved(); } catch (err: any) { toast(err.message, 'err'); }
  };
  return <form onSubmit={save}>
    <Field label={t('name')}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-3">
      <Field label={t('category')}><select className="input" value={f.category ?? ''} onChange={(e) => setF({ ...f, category: e.target.value })}>{s.settings.service_categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label={t('price') + ' (' + t('iqd') + ')'}><input className="input" inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/\D/g, '') })} required /></Field>
      <Field label={t('duration')}><input className="input" inputMode="numeric" value={f.duration_min ?? ''} onChange={(e) => setF({ ...f, duration_min: e.target.value.replace(/\D/g, '') })} /></Field>
    </div>
    <Field label={t('description')}><input className="input" value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
    <div className="text-xs font-medium text-stone-500 mb-1">{t('uses_products')}</div>
    {f.uses.map((u: any, i: number) => <div key={i} className="flex gap-2 mb-2">
      <select className="input flex-1" value={u.product_id} onChange={(e) => setF({ ...f, uses: f.uses.map((x: any, j: number) => (j === i ? { ...x, product_id: Number(e.target.value) } : x)) })}>
        <option value="">—</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}</select>
      <input className="input !w-24" inputMode="decimal" value={u.qty} onChange={(e) => setF({ ...f, uses: f.uses.map((x: any, j: number) => (j === i ? { ...x, qty: e.target.value } : x)) })} aria-label={t('qty')} />
      <button type="button" className="btn-ghost !px-2.5" onClick={() => setF({ ...f, uses: f.uses.filter((_: any, j: number) => j !== i) })} aria-label="Remove"><Trash2 size={15} /></button>
    </div>)}
    <button type="button" className="btn-ghost mb-3" onClick={() => setF({ ...f, uses: [...f.uses, { product_id: '', qty: 1 }] })}><Plus size={15} />{t('add_use')}</button>
    {f.uses.length > 0 && <p className="text-xs text-stone-500 mb-3">{t('service_cost')}: {iqd(cost)} {t('iqd')}</p>}
    <button className="btn w-full">{t('save')}</button>
  </form>;
}

export default function Services() {
  const { t } = useI18n();
  const can = useCan();
  const toast = useToast();
  const { data, reload } = useLoad(() => api.get('/services'), []);
  const products = useLoad(() => (can('inventory.view') || can('services.edit') ? api.get('/products') : Promise.resolve([])), []);
  const [edit, setEdit] = useState<any | null>(null);
  const groups = new Map<string, any[]>();
  for (const s of data ?? []) groups.set(s.category || '—', [...(groups.get(s.category || '—') ?? []), s]);
  const archive = async (s: any) => { if (!window.confirm(t('confirm_archive'))) return; try { await api.del('/services/' + s.id); reload(); } catch (e: any) { toast(e.message, 'err'); } };
  return <div>
    <PageHead title={t('services')} right={can('services.edit') && <button className="btn" onClick={() => setEdit({})}><Plus size={16} />{t('add')}</button>} />
    {data && data.length === 0 && <Card><Empty text={t('none')} /></Card>}
    <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
      {[...groups.entries()].map(([cat, list]) => <Card key={cat} title={cat}>
        <ul className="divide-y divide-[#f5efe4]">{list.map((s) => <li key={s.id} className="py-2.5 flex items-center gap-3">
          <div className="flex-1 min-w-0"><div className="font-medium text-sm">{s.name}</div>
            <div className="text-xs text-stone-500 truncate">{s.duration_min ? s.duration_min + ' min · ' : ''}{s.uses.map((u: any) => `${u.name} ${u.qty}${u.unit}`).join(', ')}</div></div>
          <b className="tabular-nums text-sm">{iqd(s.price)}</b>
          {can('services.edit') && <><button className="text-xs text-[#8a6a1f] font-semibold" onClick={() => setEdit(s)}>{t('edit')}</button><button className="text-xs text-stone-400 hover:text-rose-600" onClick={() => archive(s)}>{t('archive')}</button></>}
        </li>)}</ul>
      </Card>)}
    </div>
    {edit && <Modal title={edit.id ? t('edit') : t('add')} onClose={() => setEdit(null)}><ServiceForm initial={edit.id ? edit : undefined} products={products.data ?? []} onSaved={() => { setEdit(null); reload(); }} /></Modal>}
  </div>;
}
