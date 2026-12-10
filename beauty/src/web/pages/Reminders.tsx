import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { api, Badge, Card, dmy, Empty, PageHead, todayStr, useLoad, useToast, waLink } from '../lib';
import { useI18n } from '../i18n';
import { useSession } from '../App';

type Scope = 'due' | 'upcoming' | 'sent';
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

export default function Reminders() {
  const { t } = useI18n();
  const toast = useToast();
  const { s } = useSession();
  const [scope, setScope] = useState<Scope>('due');
  const { data, reload } = useLoad(() => api.get('/reminders?scope=' + scope), [scope]);
  const today = todayStr();
  const message = (r: any) => (s.settings.reminder_message || '')
    .replaceAll('{name}', r.customer_name).replaceAll('{service}', r.services ?? '').replaceAll('{business}', s.business_name).replaceAll('{date}', dmy(r.last_visit));
  const sent = async (r: any) => { try { await api.post(`/reminders/${r.id}/sent`); reload(); } catch (e: any) { toast(e.message, 'err'); } };
  const openWa = (r: any) => { const url = waLink(r.phone, message(r)); if (!url) return; window.open(url, '_blank', 'noopener'); sent(r); };
  const skip = async (r: any) => {
    const note = window.prompt(t('rem_skip_reason'));
    if (!note) return;
    try { await api.post(`/reminders/${r.id}/skip`, { note }); reload(); } catch (e: any) { toast(e.message, 'err'); }
  };
  const tabs: [Scope, string][] = [['due', t('rem_due') + (data?.due_count ? ` (${data.due_count})` : '')], ['upcoming', t('rem_upcoming')], ['sent', t('rem_sent')]];
  const items: any[] = data?.items ?? [];
  return <div className="space-y-5">
    <PageHead title={t('reminders')} sub={t('rem_hint')} />
    {s.settings.reminder_sender && <div className="card !p-4 !bg-[#eafaf0] text-sm flex flex-wrap gap-x-2">
      <b>{t('send_from')}: <span dir="ltr">{s.settings.reminder_sender}</span></b><span className="text-stone-600">— {t('reminder_sender_hint')}</span></div>}
    <div className="inline-flex rounded-xl bg-[#f3ebdd] p-1 gap-1 flex-wrap">
      {tabs.map(([k, label]) => <button key={k} onClick={() => setScope(k)} className={`px-4 py-1.5 rounded-lg text-sm font-semibold ${scope === k ? 'bg-white shadow-sm' : 'text-stone-600'}`}>{label}</button>)}
    </div>
    <Card>
      {!data ? <Empty text={t('loading')} /> : items.length === 0 ? <Empty text={scope === 'due' ? t('rem_none_due') : t('none')} /> :
        <ul className="divide-y divide-[#f1e8d8]">{items.map((r) => {
          const late = daysBetween(r.due_date, today);
          const wa = waLink(r.phone, message(r));
          return <li key={r.id} className="py-3 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[12rem]">
              <div className="font-semibold">{r.customer_name} <span className="text-sm font-normal text-stone-500">{r.phone || t('rem_no_phone')}</span></div>
              <div className="text-xs text-stone-500">{r.services} · {t('rem_last')} {dmy(r.last_visit)}</div>
              <div className="text-xs mt-0.5">{t('rem_due_on')} {dmy(r.due_date)}{scope === 'due' && late > 0 && <span className="text-rose-600"> · {late} {t('rem_days_late')}</span>}
                {r.note && <span className="text-stone-500"> · {r.note}</span>}</div>
            </div>
            {scope === 'sent' ? <div className="text-end text-xs text-stone-500">
              <Badge tone={r.status === 'sent' ? 'green' : 'stone'}>{r.status === 'sent' ? t('rem_status_sent') : t('rem_status_skipped')}</Badge>
              <div className="mt-1">{dmy(r.sent_at ?? r.closed_at)} · {r.sent_by_name}</div></div> :
              <div className="flex gap-2">
                {wa ? <button className="btn !bg-[#25d366] !border-[#25d366]" onClick={() => openWa(r)}><MessageCircle size={16} />{t('rem_whatsapp')}</button>
                  : <button className="btn-ghost" onClick={() => sent(r)}>{t('rem_mark_sent')}</button>}
                <button className="btn-ghost" onClick={() => skip(r)}>{t('rem_skip')}</button>
              </div>}
          </li>;
        })}</ul>}
    </Card>
  </div>;
}
