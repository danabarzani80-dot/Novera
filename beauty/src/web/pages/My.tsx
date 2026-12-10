import { useState } from 'react';
import { api, Card, DateRange, dmy, Empty, iqd, monthStart, PageHead, todayStr, useLoad } from '../lib';
import { useI18n } from '../i18n';

export default function My() {
  const { t } = useI18n();
  const [r, setR] = useState({ from: monthStart(), to: todayStr() });
  const { data } = useLoad(() => api.get(`/my?from=${r.from}&to=${r.to}`), [r.from, r.to]);
  if (!data) return <Empty text={t('loading')} />;
  if (!data.staff) return <Card><Empty text={t('no_staff_link')} /></Card>;
  const p = data.performance;
  return <div className="space-y-5">
    <PageHead title={`${t('my')} · ${data.staff.name}`} sub={data.staff.position} right={<DateRange from={r.from} to={r.to} onChange={(from, to) => setR({ from, to })} />} />
    <div className="grid grid-cols-2 gap-3">
      <div className="card !p-4"><div className="text-xs text-stone-500">{t('services_done')}</div><div className="text-2xl font-bold">{p.count}</div></div>
      <div className="card !p-4"><div className="text-xs text-stone-500">{t('revenue_brought')}</div><div className="text-2xl font-bold tabular-nums">{iqd(p.revenue)}</div></div>
    </div>
    <Card>
      <div className="scroll-x"><table className="tbl"><thead><tr><th>{t('date')}</th><th>{t('customer')}</th><th>{t('services')}</th><th className="num">{t('total')}</th></tr></thead>
        <tbody>{p.items.map((i: any, k: number) => <tr key={k}><td>{dmy(i.date)}</td><td>{i.customer ?? t('walk_in')}</td><td>{i.name}</td><td className="num">{iqd(i.total)}</td></tr>)}</tbody></table>
        {p.items.length === 0 && <Empty text={t('none')} />}</div>
    </Card>
  </div>;
}
