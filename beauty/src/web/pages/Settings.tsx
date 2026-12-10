import { useState } from 'react';
import { Download } from 'lucide-react';
import { api, Card, Field, PageHead, useToast } from '../lib';
import { useI18n } from '../i18n';
import { useSession } from '../App';

export default function Settings() {
  const { t } = useI18n();
  const toast = useToast();
  const { s, refresh } = useSession();
  const [f, setF] = useState({ business_name: s.business_name, expense_categories: s.settings.expense_categories.join('\n'), service_categories: s.settings.service_categories.join('\n'),
    reminder_days: String(s.settings.reminder_days ?? 20), reminder_message: s.settings.reminder_message ?? '', reminder_sender: s.settings.reminder_sender ?? '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const save = async () => {
    try { await api.put('/settings', { business_name: f.business_name, expense_categories: f.expense_categories.split('\n'), service_categories: f.service_categories.split('\n'),
      reminder_days: Number(f.reminder_days), reminder_message: f.reminder_message, reminder_sender: f.reminder_sender }); await refresh(); toast(t('saved')); }
    catch (e: any) { toast(e.message, 'err'); }
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.put('/auth/password', pw); setPw({ current: '', next: '' }); toast(t('saved')); } catch (err: any) { toast(err.message, 'err'); }
  };
  return <div className="space-y-5">
    <PageHead title={t('settings')} right={<a className="btn-ghost" href={import.meta.env.BASE_URL + 'api/backup'}><Download size={16} />{t('backup')}</a>} />
    <div className="grid gap-5 grid-cols-1 lg:grid-cols-2">
      <Card>
        <Field label={t('business_name')}><input className="input" value={f.business_name} onChange={(e) => setF({ ...f, business_name: e.target.value })} /></Field>
        <Field label={t('expense_categories')}><textarea className="input min-h-36" value={f.expense_categories} onChange={(e) => setF({ ...f, expense_categories: e.target.value })} /></Field>
        <Field label={t('service_categories')}><textarea className="input min-h-36" value={f.service_categories} onChange={(e) => setF({ ...f, service_categories: e.target.value })} /></Field>
        <h4 className="font-semibold text-sm mt-2 mb-3">{t('reminder_settings')}</h4>
        <Field label={t('reminder_sender')} hint={t('reminder_sender_hint')}><input className="input !w-56" inputMode="tel" dir="ltr" value={f.reminder_sender} onChange={(e) => setF({ ...f, reminder_sender: e.target.value })} /></Field>
        <Field label={t('reminder_days_default')}><input className="input !w-28" inputMode="numeric" value={f.reminder_days} onChange={(e) => setF({ ...f, reminder_days: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></Field>
        <Field label={t('reminder_message')} hint={t('reminder_message_hint')}><textarea className="input min-h-28" dir="auto" value={f.reminder_message} onChange={(e) => setF({ ...f, reminder_message: e.target.value })} /></Field>
        <button className="btn" onClick={save}>{t('save')}</button>
      </Card>
      <Card title={t('change_password')}>
        <form onSubmit={changePw}>
          <Field label={t('current_password')}><input type="password" autoComplete="current-password" className="input" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></Field>
          <Field label={t('password')} hint={t('pw_hint')}><input type="password" autoComplete="new-password" className="input" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required minLength={8} /></Field>
          <button className="btn">{t('save')}</button>
        </form>
      </Card>
    </div>
  </div>;
}
