import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

export class ApiError extends Error { constructor(m: string, public status: number, public code?: string) { super(m); } }
async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(import.meta.env.BASE_URL + 'api' + url, { method, credentials: 'same-origin', headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) window.dispatchEvent(new Event('auth:expired')); throw new ApiError(d.error || 'Request failed', r.status, d.code); }
  return d as T;
}
export const api = { get: <T = any>(u: string) => req<T>('GET', u), post: <T = any>(u: string, b?: unknown) => req<T>('POST', u, b ?? {}), put: <T = any>(u: string, b?: unknown) => req<T>('PUT', u, b ?? {}), del: <T = any>(u: string) => req<T>('DELETE', u) };

export const iqd = (n: number | null | undefined) => (Math.round(Number(n) || 0)).toLocaleString('en-US');
export const short = (n: number) => { const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : a >= 1e3 ? Math.round(n / 1e3) + 'K' : String(Math.round(n)); };
export const todayStr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());
export const monthStart = () => todayStr().slice(0, 8) + '01';
/** WhatsApp link for an Iraqi number (07xx… / 7xx… / 964…) with the message filled in. */
export function waLink(phone: string | null | undefined, msg: string): string | null {
  let d = String(phone ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '964' + d.slice(1);
  else if (d.length === 10 && d.startsWith('7')) d = '964' + d;
  if (d.length < 11) return null;
  return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
}
export const dmy = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '–');
export const pct = (a: number, b: number) => (b ? Math.round(((a - b) / Math.abs(b)) * 100) : null);

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => { setLoading(true); return fn().then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message)).finally(() => setLoading(false)); // eslint-disable-next-line
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

// ───── Toasts ─────
const ToastCtx = createContext<(m: string, kind?: 'ok' | 'err') => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; m: string; kind: string }[]>([]);
  const push = useCallback((m: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, m, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4500);
  }, []);
  return <ToastCtx.Provider value={push}>{children}
    <div className="fixed bottom-4 inset-x-0 flex flex-col items-center gap-2 z-[60] pointer-events-none px-4">
      {items.map((i) => <div key={i.id} className={`pointer-events-auto rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${i.kind === 'err' ? 'bg-rose-600 text-white' : 'bg-stone-900 text-white'}`}>{i.m}</div>)}
    </div></ToastCtx.Provider>;
}

// ───── UI ─────
export function Card({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>
    {(title || right) && <div className="flex items-center justify-between gap-3 mb-4"><h3 className="font-semibold text-stone-800 text-[15px]">{title}</h3>{right}</div>}
    {children}
  </section>;
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return <div className="fixed inset-0 z-50 bg-stone-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className={`bg-white w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col`}>
      <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100"><h3 className="font-semibold">{title}</h3><button className="p-1 rounded-lg hover:bg-stone-100" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      <div className="p-5 overflow-y-auto">{children}</div>
    </div>
  </div>;
}
export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) =>
  <label className="block mb-3"><span className="block text-xs font-medium text-stone-500 mb-1">{label}</span>{children}{hint && <span className="block text-[11px] text-stone-400 mt-1">{hint}</span>}</label>;
export const Empty = ({ text }: { text: string }) => <div className="text-center text-sm text-stone-400 py-10">{text}</div>;
export const Badge = ({ tone = 'stone', children }: { tone?: 'green' | 'amber' | 'rose' | 'stone' | 'gold'; children: ReactNode }) => {
  const m = { green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-700', rose: 'bg-rose-50 text-rose-700', stone: 'bg-stone-100 text-stone-600', gold: 'bg-[#f6ecd6] text-[#8a6a1f]' };
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${m[tone]}`}>{children}</span>;
};
export function PageHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
    <div><h1 className="font-display text-3xl text-stone-900 leading-tight">{title}</h1>{sub && <p className="text-sm text-stone-500 mt-1">{sub}</p>}</div>
    {right && <div className="flex flex-wrap gap-2">{right}</div>}
  </div>;
}
export function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (f: string, t: string) => void }) {
  return <div className="flex items-center gap-2">
    <input type="date" className="input !w-auto" value={from} onChange={(e) => onChange(e.target.value, to)} />
    <span className="text-stone-400">–</span>
    <input type="date" className="input !w-auto" value={to} onChange={(e) => onChange(from, e.target.value)} />
  </div>;
}
export function useDebounce<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const id = setTimeout(() => setD(v), ms); return () => clearTimeout(id); }, [v, ms]);
  return d;
}
