import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { BarChart3, BellRing, Boxes, ClipboardList, LayoutDashboard, LogOut, Menu, Receipt, Settings, ShieldCheck, ShoppingBag, Sparkles, User, Users, Wallet, X } from 'lucide-react';
import { api, useToast } from './lib';
import { useI18n } from './i18n';
import Dashboard from './pages/Dashboard';
import Reminders from './pages/Reminders';
import NewSale from './pages/NewSale';
import Sales from './pages/Sales';
import Customers from './pages/Customers';
import Services from './pages/Services';
import Staff from './pages/Staff';
import Inventory from './pages/Inventory';
import Expenses from './pages/Expenses';
import Reports from './pages/Reports';
import Audit from './pages/Audit';
import SettingsPage from './pages/Settings';
import My from './pages/My';

export interface Session { user: { id: number; name: string; username: string; role: string; staff_id: number | null }; perms: string[]; business_name: string;
  settings: { note_step: number; expense_categories: string[]; service_categories: string[]; payment_methods: string[]; reminder_days: number; reminder_message: string; reminder_sender: string } }
const SessionCtx = createContext<{ s: Session; refresh: () => Promise<void> }>(null as any);
export const useSession = () => useContext(SessionCtx);
export const useCan = () => { const { s } = useSession(); return (p: string) => s.perms.includes(p); };

const NAV: { id: string; perm: string; icon: any; key: string }[] = [
  { id: 'dashboard', perm: 'dashboard', icon: LayoutDashboard, key: 'dashboard' },
  { id: 'new-sale', perm: 'sales', icon: Sparkles, key: 'new_sale' },
  { id: 'sales', perm: 'sales', icon: Receipt, key: 'sales' },
  { id: 'customers', perm: 'customers', icon: Users, key: 'customers' },
  { id: 'reminders', perm: 'sales', icon: BellRing, key: 'reminders' },
  { id: 'services', perm: 'services.view', icon: ShoppingBag, key: 'services' },
  { id: 'staff', perm: 'staff', icon: User, key: 'staff' },
  { id: 'inventory', perm: 'inventory.view', icon: Boxes, key: 'inventory' },
  { id: 'expenses', perm: 'expenses', icon: Wallet, key: 'expenses' },
  { id: 'reports', perm: 'reports', icon: BarChart3, key: 'reports' },
  { id: 'my', perm: 'my', icon: ClipboardList, key: 'my' },
  { id: 'audit', perm: 'audit', icon: ShieldCheck, key: 'audit' },
  { id: 'settings', perm: 'settings', icon: Settings, key: 'settings' },
];
const PAGES: Record<string, () => ReactNode> = {
  dashboard: () => <Dashboard />, 'new-sale': () => <NewSale />, sales: () => <Sales />, customers: () => <Customers />, services: () => <Services />,
  staff: () => <Staff />, inventory: () => <Inventory />, expenses: () => <Expenses />, reports: () => <Reports />, audit: () => <Audit />,
  settings: () => <SettingsPage />, my: () => <My />, reminders: () => <Reminders />,
};

const useHash = () => {
  const read = () => window.location.hash.replace(/^#\/?/, '').split('?')[0];
  const [h, setH] = useState(read());
  useEffect(() => { const f = () => setH(read()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return h;
};
export const go = (page: string) => { window.location.hash = '/' + page; };

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const { t } = useI18n();
  return <div className="text-center">
    <svg viewBox="0 0 64 64" className={size === 'lg' ? 'w-16 h-16 mx-auto' : 'w-12 h-12 mx-auto'} aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill="none" stroke="#b8903c" strokeWidth="1.5" />
      <path d="M32 12c-8 6-12 13-12 20 0 7 5 12 12 12s12-5 12-12c0-7-4-14-12-20z" fill="none" stroke="#b8903c" strokeWidth="1.6" />
      <path d="M32 18v26M24 30c3 2 5 5 8 9M40 30c-3 2-5 5-8 9" stroke="#b8903c" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </svg>
    <div className="font-display text-2xl text-stone-900 leading-tight mt-1">Juwankarya Sardam</div>
    <div className="text-xs text-stone-500 tracking-wide">{t('app_tag')}</div>
  </div>;
}

function LangSwitch() {
  const { lang, setLang } = useI18n();
  return <div className="flex bg-[#f3ebdd] rounded-full p-0.5 text-xs font-semibold">
    {([['en', 'EN'], ['ku', 'کوردی']] as const).map(([l, label]) =>
      <button key={l} onClick={() => { setLang(l); api.put('/auth/lang', { lang: l }).catch(() => {}); }} className={`px-3 py-1 rounded-full ${lang === l ? 'bg-white shadow-sm text-stone-900' : 'text-stone-500'}`}>{label}</button>)}
  </div>;
}

function AuthScreen({ needsSetup, onDone }: { needsSetup: boolean; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [f, setF] = useState({ name: '', username: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [recover, setRecover] = useState(false);
  if (recover) return <RecoverScreen onBack={() => setRecover(false)} />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await api.post(needsSetup ? '/auth/setup' : '/auth/login', f); onDone(); } catch (err: any) { toast(err.message, 'err'); } finally { setBusy(false); }
  };
  return <div className="min-h-screen flex items-center justify-center p-4">
    <form onSubmit={submit} className="card w-full max-w-sm !p-7">
      <div className="flex justify-end mb-2"><LangSwitch /></div>
      <Logo size="lg" />
      <h2 className="text-center font-semibold mt-6 mb-1">{needsSetup ? t('setup_title') : t('sign_in')}</h2>
      {needsSetup && <p className="text-center text-xs text-stone-500 mb-4">{t('setup_hint')}</p>}
      <div className="mt-4">
        {needsSetup && <label className="block mb-3"><span className="text-xs text-stone-500">{t('full_name')}</span><input className="input mt-1" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>}
        <label className="block mb-3"><span className="text-xs text-stone-500">{t('username')}</span><input className="input mt-1" autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required /></label>
        <label className="block mb-4"><span className="text-xs text-stone-500">{t('password')}</span><input className="input mt-1" type="password" autoComplete={needsSetup ? 'new-password' : 'current-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={needsSetup ? 8 : undefined} />
          {needsSetup && <span className="text-[11px] text-stone-400">{t('pw_hint')}</span>}</label>
        <button className="btn w-full" disabled={busy}>{needsSetup ? t('create') : t('sign_in')}</button>
        {!needsSetup && <button type="button" className="w-full text-center text-xs text-stone-500 hover:text-stone-800 mt-3" onClick={() => setRecover(true)}>{t('forgot')}</button>}
      </div>
    </form>
  </div>;
}

function RecoverScreen({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [info, setInfo] = useState<{ allowed: boolean; by?: string; users?: { username: string; name: string; role: string }[] } | null>(null);
  const [f, setF] = useState({ username: '', password: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/auth/recover').then((r: any) => { setInfo(r); if (r.users?.[0]) setF((x) => ({ ...x, username: r.users[0].username })); }).catch(() => setInfo({ allowed: false })); }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await api.post('/auth/recover', f); toast(t('recover_done')); onBack(); } catch (err: any) { toast(err.message, 'err'); } finally { setBusy(false); }
  };
  return <div className="min-h-screen flex items-center justify-center p-4">
    <form onSubmit={submit} className="card w-full max-w-sm !p-7">
      <div className="flex justify-end mb-2"><LangSwitch /></div>
      <Logo size="lg" />
      <h2 className="text-center font-semibold mt-6 mb-3">{t('recover_title')}</h2>
      {!info ? <p className="text-center text-xs text-stone-500">{t('loading')}</p>
        : !info.allowed ? <p className="text-sm text-stone-600 leading-relaxed">{t('recover_need_pos')}</p>
        : <div>
          <p className="text-xs text-stone-500 mb-4">{t('recover_as')} <b>{info.by}</b></p>
          <label className="block mb-3"><span className="text-xs text-stone-500">{t('account')}</span>
            <select className="input mt-1" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })}>
              {info.users!.map((u) => <option key={u.username} value={u.username}>{u.name} ({u.username}) – {u.role}</option>)}
            </select></label>
          <label className="block mb-4"><span className="text-xs text-stone-500">{t('recover_pw')}</span><input className="input mt-1" type="password" autoComplete="new-password" minLength={8} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
            <span className="text-[11px] text-stone-400">{t('pw_hint')}</span></label>
          <button className="btn w-full" disabled={busy}>{t('save')}</button>
        </div>}
      <button type="button" className="w-full text-center text-xs text-stone-500 hover:text-stone-800 mt-3" onClick={onBack}>{t('back')}</button>
    </form>
  </div>;
}

export default function App() {
  const { t, setLang } = useI18n();
  const [state, setState] = useState<{ loading: boolean; needsSetup: boolean; s: Session | null }>({ loading: true, needsSetup: false, s: null });
  const [menu, setMenu] = useState(false);
  const page = useHash();
  const refresh = useCallback(async () => {
    try {
      const st = await api.get('/auth/status');
      if (st.needsSetup) return setState({ loading: false, needsSetup: true, s: null });
      const s = await api.get<Session>('/auth/me');
      if ((s.user as any).lang) setLang((s.user as any).lang);
      setState({ loading: false, needsSetup: false, s });
    } catch { setState({ loading: false, needsSetup: false, s: null }); }
    // eslint-disable-next-line
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { const h = () => setState((x) => ({ ...x, s: null })); window.addEventListener('auth:expired', h); return () => window.removeEventListener('auth:expired', h); }, []);
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [page]);

  if (state.loading) return <div className="min-h-screen flex items-center justify-center text-stone-400">{t('loading')}</div>;
  if (!state.s) return <AuthScreen needsSetup={state.needsSetup} onDone={refresh} />;
  const s = state.s;
  const nav = NAV.filter((n) => s.perms.includes(n.perm));
  const current = nav.find((n) => n.id === page) ? page : nav[0].id;
  const logout = async () => { await api.post('/auth/logout'); setState({ loading: false, needsSetup: false, s: null }); };
  const initials = s.user.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();

  return <SessionCtx.Provider value={{ s, refresh }}>
    <div className="min-h-screen flex">
      <aside className={`${menu ? 'flex' : 'hidden'} lg:flex fixed lg:sticky top-0 start-0 z-40 h-screen w-64 shrink-0 bg-[#fbf8f2] border-e border-[#efe6d6] flex-col`}>
        <div className="px-5 pt-6 pb-5 relative"><Logo />
          <button className="lg:hidden absolute top-3 end-3 p-1" onClick={() => setMenu(false)} aria-label="Close menu"><X size={18} /></button></div>
        <nav className="flex-1 overflow-y-auto px-3 space-y-1">
          {nav.map((n) => { const I = n.icon; const on = n.id === current;
            return <a key={n.id} href={'#/' + n.id} className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[14px] font-medium ${on ? 'bg-gradient-to-r from-[#c9a24f] to-[#b8903c] text-white shadow-sm' : 'text-stone-600 hover:bg-[#f3ebdd]'}`}><I size={18} />{t(n.key)}</a>; })}
        </nav>
        <div className="p-4 m-3 rounded-2xl bg-gradient-to-br from-[#f6ecd6] to-[#efe2c7] text-center">
          <div className="font-display text-xl text-[#7a5c1b] italic">Look good,<br />feel great</div>
        </div>
      </aside>
      {menu && <div className="fixed inset-0 z-30 bg-stone-900/30 lg:hidden" onClick={() => setMenu(false)} />}
      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-20 bg-[#faf6ef]/90 backdrop-blur border-b border-[#efe6d6]">
          <div className="flex items-center gap-3 px-4 sm:px-6 py-3">
            <button className="lg:hidden p-2 -ms-2 rounded-lg hover:bg-[#f3ebdd]" onClick={() => setMenu(true)} aria-label="Menu"><Menu size={20} /></button>
            <div className="flex-1" />
            <LangSwitch />
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#c9a24f] to-[#8a6a1f] text-white text-xs font-bold flex items-center justify-center">{initials}</div>
              <div className="hidden sm:block leading-tight"><div className="text-sm font-semibold">{s.user.name}</div><div className="text-[11px] text-stone-500">{t(s.user.role)}</div></div>
            </div>
            <button className="p-2 rounded-lg hover:bg-[#f3ebdd] text-stone-500" onClick={logout} title={t('logout')} aria-label={t('logout')}><LogOut size={18} /></button>
          </div>
        </header>
        <main className="px-4 sm:px-6 py-6 max-w-[1400px] mx-auto">{PAGES[current]()}</main>
      </div>
    </div>
  </SessionCtx.Provider>;
}
