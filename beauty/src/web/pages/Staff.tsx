import { useState } from 'react';
import { Banknote, Plus } from 'lucide-react';
import { api, Badge, Card, Empty, Field, iqd, Modal, PageHead, todayStr, useLoad, useToast } from '../lib';
import { useI18n } from '../i18n';
import { useCan } from '../App';

function StaffForm({ initial, onSaved }: { initial?: any; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [f, setF] = useState<any>(initial ?? { name: '', position: '', phone: '', salary: '', start_date: '', notes: '' });
  const set = (k: string, digits = false) => (e: any) => setF({ ...f, [k]: digits ? e.target.value.replace(/\D/g, '') : e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await (f.id ? api.put('/staff/' + f.id, f) : api.post('/staff', f)); toast(t('saved')); onSaved(); } catch (err: any) { toast(err.message, 'err'); }
  };
  return <form onSubmit={save}>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
      <Field label={t('name')}><input className="input" value={f.name} onChange={set('name')} required /></Field>
      <Field label={t('position')}><input className="input" value={f.position ?? ''} onChange={set('position')} /></Field>
      <Field label={t('phone')}><input className="input" value={f.phone ?? ''} onChange={set('phone')} /></Field>
      <Field label={t('salary') + ' (' + t('iqd') + ')'}><input className="input" inputMode="numeric" value={f.salary} onChange={set('salary', true)} /></Field>
      <Field label={t('start_date')}><input type="date" className="input" value={f.start_date ?? ''} onChange={set('start_date')} /></Field>
    </div>
    <Field label={t('notes')}><input className="input" value={f.notes ?? ''} onChange={set('notes')} /></Field>
    <button className="btn w-full">{t('save')}</button>
  </form>;
}

function PaySalaries({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const [date, setDate] = useState(todayStr());
  const run = async () => {
    try { const r = await api.post('/staff/pay-salaries', { month, date }); toast(`${t('paid_to')}: ${r.paid.length ? r.paid.join(', ') : '—'}`); onDone(); } catch (e: any) { toast(e.message, 'err'); }
  };
  return <div>
    <p className="text-sm text-stone-600 mb-4">{t('pay_salaries_hint')}</p>
    <div className="grid grid-cols-2 gap-3"><Field label={t('month')}><input type="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
      <Field label={t('date')}><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
    <button className="btn w-full" onClick={run}>{t('pay_salaries')}</button>
  </div>;
}

function UserForm({ initial, staff, onSaved }: { initial?: any; staff: any[]; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [f, setF] = useState<any>(initial ? { ...initial, password: '' } : { name: '', username: '', password: '', role: 'receptionist', staff_id: '' });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await (f.id ? api.put('/users/' + f.id, { role: f.role, active: f.active, staff_id: f.staff_id || null, password: f.password || undefined }) : api.post('/users', f)); toast(t('saved')); onSaved(); } catch (err: any) { toast(err.message, 'err'); }
  };
  return <form onSubmit={save}>
    {!f.id && <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
      <Field label={t('full_name')}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
      <Field label={t('username')}><input className="input" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required /></Field></div>}
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
      <Field label={t('role')}><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{['owner', 'manager', 'receptionist', 'employee'].map((r) => <option key={r} value={r}>{t(r)}</option>)}</select></Field>
      <Field label={t('linked_staff')}><select className="input" value={f.staff_id ?? ''} onChange={(e) => setF({ ...f, staff_id: e.target.value ? Number(e.target.value) : '' })}><option value="">—</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
    </div>
    <Field label={f.id ? t('new_password') : t('password')} hint={t('pw_hint')}><input type="password" autoComplete="new-password" className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required={!f.id} minLength={8} /></Field>
    {f.id && <label className="flex items-center gap-2 text-sm mb-4"><input type="checkbox" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked ? 1 : 0 })} />{t('active')}</label>}
    <button className="btn w-full">{t('save')}</button>
  </form>;
}

export default function Staff() {
  const { t } = useI18n();
  const can = useCan();
  const toast = useToast();
  const { data, reload } = useLoad(() => api.get('/staff'), []);
  const users = useLoad(() => (can('users') ? api.get('/users') : Promise.resolve([])), []);
  const [edit, setEdit] = useState<any | null>(null);
  const [userEdit, setUserEdit] = useState<any | null>(null);
  const [pay, setPay] = useState(false);
  const archive = async (s: any) => { if (!window.confirm(t('confirm_archive'))) return; try { await api.del('/staff/' + s.id); reload(); users.reload(); } catch (e: any) { toast(e.message, 'err'); } };
  return <div className="space-y-5">
    <PageHead title={t('staff')} right={<>{can('expenses') && <button className="btn-ghost" onClick={() => setPay(true)}><Banknote size={16} />{t('pay_salaries')}</button>}<button className="btn" onClick={() => setEdit({})}><Plus size={16} />{t('add')}</button></>} />
    <Card>
      <div className="scroll-x"><table className="tbl">
        <thead><tr><th>{t('name')}</th><th>{t('position')}</th><th>{t('phone')}</th><th className="num">{t('salary')}</th><th className="num">{t('services_done')}</th><th className="num">{t('revenue_brought')}</th><th></th></tr></thead>
        <tbody>{(data ?? []).map((s: any) => <tr key={s.id}><td className="font-medium">{s.name}</td><td>{s.position}</td><td>{s.phone}</td><td className="num">{iqd(s.salary)}</td>
          <td className="num">{s.month?.count ?? 0}</td><td className="num">{iqd(s.month?.revenue)}</td>
          <td className="text-end whitespace-nowrap">{can('records.edit') && <><button className="text-xs text-[#8a6a1f] font-semibold me-3" onClick={() => setEdit(s)}>{t('edit')}</button><button className="text-xs text-stone-400 hover:text-rose-600" onClick={() => archive(s)}>{t('archive')}</button></>}</td></tr>)}</tbody>
      </table>{data && data.length === 0 && <Empty text={t('none')} />}</div>
    </Card>
    {can('users') && <Card title={t('users')} right={<button className="btn-ghost" onClick={() => setUserEdit({})}><Plus size={15} />{t('add')}</button>}>
      <div className="scroll-x"><table className="tbl">
        <thead><tr><th>{t('name')}</th><th>{t('username')}</th><th>{t('role')}</th><th>{t('linked_staff')}</th><th>{t('status')}</th><th></th></tr></thead>
        <tbody>{(users.data ?? []).map((u: any) => <tr key={u.id}><td className="font-medium">{u.name}</td><td>{u.username}</td><td><Badge tone="gold">{t(u.role)}</Badge></td><td>{u.staff_name ?? '—'}</td>
          <td>{u.active ? <Badge tone="green">{t('active')}</Badge> : <Badge>{t('disabled')}</Badge>}</td>
          <td className="text-end"><button className="text-xs text-[#8a6a1f] font-semibold" onClick={() => setUserEdit(u)}>{t('edit')}</button></td></tr>)}</tbody>
      </table></div>
    </Card>}
    {edit && <Modal title={edit.id ? t('edit') : t('add')} onClose={() => setEdit(null)}><StaffForm initial={edit.id ? edit : undefined} onSaved={() => { setEdit(null); reload(); }} /></Modal>}
    {userEdit && <Modal title={userEdit.id ? userEdit.name : t('users')} onClose={() => setUserEdit(null)}><UserForm initial={userEdit.id ? userEdit : undefined} staff={data ?? []} onSaved={() => { setUserEdit(null); users.reload(); }} /></Modal>}
    {pay && <Modal title={t('pay_salaries')} onClose={() => setPay(false)}><PaySalaries onDone={() => setPay(false)} /></Modal>}
  </div>;
}
