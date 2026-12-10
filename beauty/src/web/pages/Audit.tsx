import { useState } from 'react';
import { api, Card, Empty, PageHead, useDebounce, useLoad } from '../lib';
import { useI18n } from '../i18n';

export default function Audit() {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const dq = useDebounce(q);
  const { data } = useLoad(() => api.get('/audit?q=' + encodeURIComponent(dq)), [dq]);
  return <div>
    <PageHead title={t('audit')} />
    <Card>
      <input className="input mb-4 max-w-sm" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="scroll-x"><table className="tbl">
        <thead><tr><th>{t('date')}</th><th>{t('user')}</th><th>{t('action')}</th><th>{t('details')}</th></tr></thead>
        <tbody>{(data ?? []).map((a: any) => <tr key={a.id}>
          <td className="whitespace-nowrap text-xs">{new Date(a.ts).toLocaleString('en-GB', { timeZone: 'Asia/Baghdad' })}</td>
          <td>{a.user_name ?? '—'}{a.role ? <span className="text-xs text-stone-400"> · {t(a.role)}</span> : null}</td>
          <td><code className="text-xs">{a.action}</code></td>
          <td className="text-xs text-stone-600 max-w-[32rem] break-words">{a.details}</td></tr>)}</tbody>
      </table>{data && data.length === 0 && <Empty text={t('none')} />}</div>
    </Card>
  </div>;
}
