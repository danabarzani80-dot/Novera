import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Line } from 'recharts';
import { AlertTriangle, BellRing, ArrowDownRight, ArrowUpRight, CalendarClock, Coins, Receipt, TrendingUp, Users } from 'lucide-react';
import { Card, Empty, dmy, iqd, pct, short, useLoad, api } from '../lib';
import { useI18n } from '../i18n';
import { go } from '../App';

const PIE = ['#a98bd0', '#e8a9b6', '#f1c96b', '#9cc7b4', '#c9a24f', '#8fb3dd'];

function Kpi({ icon: I, label, value, prev, tone, unit = true, inverse }: { icon: any; label: string; value: number; prev?: number; tone: string; unit?: boolean; inverse?: boolean }) {
  const { t } = useI18n();
  const ch = prev === undefined ? null : pct(value, prev);
  const good = ch === null ? null : inverse ? ch <= 0 : ch >= 0;
  return <div className={`card !p-5 ${tone}`}>
    <div className="flex items-start gap-4">
      <div className="w-12 h-12 rounded-full bg-white/70 flex items-center justify-center shrink-0"><I size={22} className="text-[#8a6a1f]" /></div>
      <div className="min-w-0">
        <div className="text-2xl font-bold tracking-tight tabular-nums whitespace-nowrap">{unit ? short(value) : iqd(value)} {unit && <span className="text-sm font-semibold text-stone-500">{t('iqd')}</span>}</div>
        <div className="text-sm text-stone-600">{label}</div>
        {ch !== null && <div className={`text-xs font-semibold mt-1 flex items-center gap-1 ${good ? 'text-emerald-600' : 'text-rose-600'}`}>
          {ch >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{ch >= 0 ? '+' : ''}{ch}% <span className="font-normal text-stone-400">{t('vs_last')}</span></div>}
      </div>
    </div>
  </div>;
}

export default function Dashboard() {
  const { t } = useI18n();
  const { data: d, error } = useLoad(() => api.get('/dashboard'), []);
  const rem = useLoad(() => api.get('/reminders?scope=due').catch(() => null), []);
  if (error) return <Empty text={error} />;
  if (!d) return <Empty text={t('loading')} />;
  const c = d.current, p = d.previous;
  const series = d.series.map((x: any) => ({ ...x, day: x.date.slice(8) }));
  const svcTotal = d.top_services.reduce((s: number, x: any) => s + x.revenue, 0);
  const maxStaff = Math.max(1, ...d.staff.map((s: any) => s.revenue));
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div><h1 className="font-display text-3xl">{t('dashboard')}</h1><p className="text-sm text-stone-500">{t('this_month')} · {dmy(d.month.first)} – {dmy(d.month.last)}</p></div>
      <div className="text-sm text-stone-600">{t('today_sales')}: <b className="tabular-nums">{iqd(d.today_sales.t)}</b> {t('iqd')} · {d.today_sales.n} {t('visits')}</div>
    </div>
    {rem.data?.due_count > 0 && <button onClick={() => go('reminders')} className="w-full card !p-4 !bg-[#f6ecd6] flex items-center gap-3 text-start">
      <BellRing size={20} className="text-[#8a6a1f] shrink-0" /><span className="flex-1"><b>{rem.data.due_count}</b> {t('rem_banner')}</span><span className="text-sm font-semibold text-[#8a6a1f]">{t('rem_open')} →</span></button>}
    <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi icon={TrendingUp} label={t('revenue')} value={c.revenue} prev={p.revenue} tone="!bg-[#fbf3e4]" />
      <Kpi icon={Receipt} label={t('expenses_k')} value={c.expenses} prev={p.expenses} tone="!bg-[#fbeef0]" inverse />
      <Kpi icon={Coins} label={t('net_profit')} value={c.net_profit} prev={p.net_profit} tone="!bg-[#eef7f1]" />
      <Kpi icon={Users} label={`${t('total_customers')} · +${d.customers.new_this_month} ${t('new_customers')}`} value={d.customers.total} unit={false} tone="!bg-[#f2eef9]" />
    </div>
    <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
      <div className="card !p-4"><div className="text-xs text-stone-500">{t('cash_collected')}</div><div className="text-xl font-bold tabular-nums">{iqd(c.cash_collected)} <span className="text-xs text-stone-500">{t('iqd')}</span></div></div>
      <div className="card !p-4"><div className="text-xs text-stone-500">{t('gross_profit')}</div><div className="text-xl font-bold tabular-nums">{iqd(c.gross_profit)} <span className="text-xs text-stone-500">{t('iqd')}</span></div></div>
      <button className="card !p-4 text-start hover:border-[#d9c49a]" onClick={() => go('reports')}><div className="text-xs text-stone-500">{t('outstanding')} · {d.receivables.count}</div><div className="text-xl font-bold tabular-nums text-rose-700">{iqd(d.receivables.total)} <span className="text-xs text-stone-500">{t('iqd')}</span></div></button>
    </div>
    <div className="grid gap-4 grid-cols-1 xl:grid-cols-5">
      <Card title={t('rev_vs_exp')} className="xl:col-span-3">
        <div className="h-[280px]" role="img" aria-label={t('rev_vs_exp')}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c9a24f" stopOpacity={0.35} /><stop offset="100%" stopColor="#c9a24f" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="#f1eadd" strokeDasharray="0" vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#a8a29e' }} tickLine={false} axisLine={false} interval={4} />
              <YAxis tickFormatter={short} tick={{ fontSize: 11, fill: '#a8a29e' }} tickLine={false} axisLine={false} width={44} />
              <Tooltip formatter={(v: any) => iqd(v) + ' ' + t('iqd')} labelFormatter={(_l, pl: any) => dmy(pl?.[0]?.payload?.date)} />
              <Area type="linear" dataKey="revenue" name={t('revenue')} stroke="#b8903c" strokeWidth={2.5} fill="url(#g)" />
              <Line type="linear" dataKey="expenses" name={t('expenses_k')} stroke="#e8a9b6" strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card title={t('top_services')} className="xl:col-span-2">
        {d.top_services.length === 0 ? <Empty text={t('none')} /> : <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="w-44 h-44 relative shrink-0">
            <ResponsiveContainer><PieChart><Pie data={d.top_services} dataKey="revenue" nameKey="name" innerRadius={52} outerRadius={80} stroke="none">
              {d.top_services.map((_: any, i: number) => <Cell key={i} fill={PIE[i % PIE.length]} />)}</Pie><Tooltip formatter={(v: any) => iqd(v)} /></PieChart></ResponsiveContainer>
          </div>
          <ul className="flex-1 w-full space-y-2 text-sm">{d.top_services.map((s: any, i: number) =>
            <li key={s.name} className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: PIE[i % PIE.length] }} /><span className="flex-1 truncate">{s.name}</span><span className="font-semibold tabular-nums">{Math.round((s.revenue / svcTotal) * 100)}%</span></li>)}</ul>
        </div>}
      </Card>
    </div>
    <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
      <Card title={t('staff_perf')}>
        {d.staff.length === 0 ? <Empty text={t('none')} /> : <ul className="space-y-3">{d.staff.map((s: any) => <li key={s.id}>
          <div className="flex justify-between text-sm"><span className="font-medium truncate">{s.name} <span className="text-stone-400 text-xs">{s.position}</span></span><span className="tabular-nums">{short(s.revenue)}</span></div>
          <div className="h-2 rounded-full bg-[#f3ebdd] mt-1"><div className="h-2 rounded-full bg-gradient-to-r from-[#d8b56a] to-[#b8903c]" style={{ width: `${(s.revenue / maxStaff) * 100}%` }} /></div>
        </li>)}</ul>}
      </Card>
      <Card title={t('low_stock')} right={<button className="text-xs text-[#8a6a1f] font-semibold" onClick={() => go('inventory')}>{t('view_all')}</button>}>
        {d.low_stock.length === 0 && d.expiring.length === 0 ? <Empty text="✓" /> : <ul className="space-y-2 text-sm">
          {d.low_stock.map((p: any) => <li key={'l' + p.id} className="flex items-center gap-2"><AlertTriangle size={15} className="text-rose-500 shrink-0" /><span className="flex-1 truncate">{p.name}</span><span className="text-rose-600 font-semibold tabular-nums">{p.stock} {p.unit}</span></li>)}
          {d.expiring.map((p: any) => <li key={'e' + p.id} className="flex items-center gap-2"><CalendarClock size={15} className="text-amber-500 shrink-0" /><span className="flex-1 truncate">{p.name}</span><span className="text-amber-700 text-xs">{t('expiry')} {dmy(p.expiry_date)}</span></li>)}
        </ul>}
      </Card>
      <Card title={t('recent_sales')} right={<button className="text-xs text-[#8a6a1f] font-semibold" onClick={() => go('sales')}>{t('view_all')}</button>}>
        {d.recent.length === 0 ? <Empty text={t('none')} /> : <ul className="divide-y divide-[#f5efe4] text-sm">{d.recent.map((r: any) =>
          <li key={r.id} className="py-2 flex items-center gap-3"><div className="min-w-0 flex-1"><div className="font-medium truncate">{r.customer || t('walk_in')}</div><div className="text-xs text-stone-500 truncate">{r.items}</div></div>
            <div className="text-end"><div className="font-semibold tabular-nums">{iqd(r.total)}</div><div className="text-[11px] text-stone-400">{dmy(r.date)}</div></div></li>)}</ul>}
      </Card>
    </div>
  </div>;
}
