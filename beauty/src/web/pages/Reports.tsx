import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, Card, DateRange, dmy, Empty, iqd, monthStart, PageHead, short, todayStr, useLoad } from '../lib';
import { useI18n } from '../i18n';

const Row = ({ label, value, bold, neg, sub }: { label: string; value: number; bold?: boolean; neg?: boolean; sub?: boolean }) =>
  <div className={`flex justify-between py-1.5 ${bold ? 'font-bold border-t border-[#efe6d6] mt-1 pt-2' : ''} ${sub ? 'ps-4 text-stone-500 text-[13px]' : ''}`}>
    <span>{label}</span><span className={`tabular-nums ${neg ? 'text-rose-700' : ''}`}>{neg && value ? '−' : ''}{iqd(value)}</span></div>;

export default function Reports() {
  const { t } = useI18n();
  const [r, setR] = useState({ from: monthStart(), to: todayStr() });
  const [year, setYear] = useState(Number(todayStr().slice(0, 4)));
  const { data: p } = useLoad(() => api.get(`/reports/pnl?from=${r.from}&to=${r.to}`), [r.from, r.to]);
  const { data: months } = useLoad(() => api.get(`/reports/monthly?year=${year}`), [year]);
  const { data: debtors } = useLoad(() => api.get('/receivables'), []);
  return <div className="space-y-5">
    <PageHead title={t('reports')} right={<DateRange from={r.from} to={r.to} onChange={(from, to) => setR({ from, to })} />} />
    {!p ? <Empty text={t('loading')} /> : <div className="grid gap-5 grid-cols-1 lg:grid-cols-2">
      <Card title={`${t('pnl')} · ${dmy(p.from)} – ${dmy(p.to)}`}>
        <div className="text-sm">
          <Row label={t('gross_sales')} value={p.gross_sales} />
          <Row label={t('discount')} value={p.discounts} neg />
          <Row label={t('revenue')} value={p.revenue} bold />
          <Row label={t('cogs')} value={p.cogs} neg />
          <Row label={t('gross_profit')} value={p.gross_profit} bold />
          {p.expense_breakdown.map((e: any) => <Row key={e.category} label={e.category} value={e.amount} neg sub />)}
          <Row label={t('expenses_k')} value={p.expenses} neg />
          <Row label={t('stock_loss')} value={p.stock_loss} neg />
          <div className={`flex justify-between py-2 mt-2 rounded-xl px-3 font-bold text-base ${p.net_profit >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}><span>{t('net_profit')}</span><span className="tabular-nums">{iqd(p.net_profit)} {t('iqd')}</span></div>
        </div>
        <div className="grid grid-cols-2 gap-3 mt-4 text-sm">
          <div className="rounded-xl bg-[#faf6ef] p-3"><div className="text-xs text-stone-500">{t('cash_collected')}</div><b className="tabular-nums">{iqd(p.cash_collected)}</b></div>
          <div className="rounded-xl bg-[#faf6ef] p-3"><div className="text-xs text-stone-500">{t('unpaid_period')}</div><b className="tabular-nums text-rose-700">{iqd(p.unpaid_from_period)}</b></div>
          <div className="rounded-xl bg-[#faf6ef] p-3"><div className="text-xs text-stone-500">{t('stock_purchases')}</div><b className="tabular-nums">{iqd(p.stock_purchases)}</b></div>
          <div className="rounded-xl bg-[#faf6ef] p-3"><div className="text-xs text-stone-500">{t('visits')}</div><b>{p.sales_count}</b></div>
        </div>
        {p.methods.length > 0 && <div className="mt-4 text-sm"><div className="text-xs text-stone-500 mb-1">{t('by_method')}</div>{p.methods.map((m: any) => <div key={m.method} className="flex justify-between"><span>{t(m.method)}</span><span className="tabular-nums">{iqd(m.amount)}</span></div>)}</div>}
      </Card>
      <Card title={t('by_service')}>
        {p.services.length === 0 ? <Empty text={t('none')} /> : <div className="scroll-x"><table className="tbl">
          <thead><tr><th>{t('items')}</th><th className="num">{t('qty')}</th><th className="num">{t('revenue')}</th><th className="num">{t('cost')}</th><th className="num">{t('margin')}</th></tr></thead>
          <tbody>{p.services.map((s: any) => <tr key={s.name}><td>{s.name}</td><td className="num">{s.n}</td><td className="num">{iqd(s.revenue)}</td><td className="num">{iqd(s.cost)}</td>
            <td className="num">{s.revenue ? Math.round(((s.revenue - s.cost) / s.revenue) * 100) + '%' : '–'}</td></tr>)}</tbody></table></div>}
      </Card>
    </div>}
    <Card title={t('by_month')} right={<select className="input !w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label={t('year')}>{[0, 1, 2].map((i) => { const y = Number(todayStr().slice(0, 4)) - i; return <option key={y}>{y}</option>; })}</select>}>
      {months && <>
        <div className="h-[240px] mb-4" role="img" aria-label={t('by_month')}><ResponsiveContainer><BarChart data={months.map((m: any) => ({ ...m, m: m.month.slice(5) }))}>
          <CartesianGrid vertical={false} stroke="#f1eadd" /><XAxis dataKey="m" tick={{ fontSize: 11, fill: '#a8a29e' }} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={short} tick={{ fontSize: 11, fill: '#a8a29e' }} tickLine={false} axisLine={false} width={44} />
          <Tooltip formatter={(v: any) => iqd(v)} />
          <Bar dataKey="revenue" name={t('revenue')} fill="#c9a24f" radius={[6, 6, 0, 0]} /><Bar dataKey="expenses" name={t('expenses_k')} fill="#e8a9b6" radius={[6, 6, 0, 0]} /><Bar dataKey="net_profit" name={t('net_profit')} fill="#9cc7b4" radius={[6, 6, 0, 0]} />
        </BarChart></ResponsiveContainer></div>
        <div className="scroll-x"><table className="tbl"><thead><tr><th>{t('month')}</th><th className="num">{t('revenue')}</th><th className="num">{t('cogs')}</th><th className="num">{t('expenses_k')}</th><th className="num">{t('net_profit')}</th><th className="num">{t('cash_collected')}</th></tr></thead>
          <tbody>{months.map((m: any) => <tr key={m.month}><td>{m.month}</td><td className="num">{iqd(m.revenue)}</td><td className="num">{iqd(m.cogs)}</td><td className="num">{iqd(m.expenses)}</td>
            <td className={`num font-semibold ${m.net_profit < 0 ? 'text-rose-700' : ''}`}>{iqd(m.net_profit)}</td><td className="num">{iqd(m.cash_collected)}</td></tr>)}</tbody></table></div>
      </>}
    </Card>
    <Card title={t('debtors')}>
      {!debtors || debtors.length === 0 ? <Empty text={t('none')} /> : <div className="scroll-x"><table className="tbl"><thead><tr><th>{t('name')}</th><th>{t('phone')}</th><th className="num">{t('balance')}</th></tr></thead>
        <tbody>{debtors.map((d: any) => <tr key={d.id}><td>{d.name}</td><td>{d.phone}</td><td className="num font-semibold text-rose-700">{iqd(d.balance)}</td></tr>)}</tbody></table></div>}
    </Card>
  </div>;
}
