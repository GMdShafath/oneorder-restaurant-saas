import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, BarChart3, Bell, BellOff, Boxes, Building2, ChefHat, CreditCard, FileText, LayoutDashboard, LifeBuoy, LogOut, Menu as MenuIcon,
  Plug, Receipt, Settings, ShoppingBag, Store, Users, UtensilsCrossed, Volume2, VolumeX, Wallet,
} from 'lucide-react';
import { useAuth, can } from '../store/auth';
import { api, logout } from '../lib/api';
import { useAlerts, useOrderAlerts } from '../hooks/useLive';
import { Skeleton, useAction, useGet, Alert } from './ui';
import { dateTime, title } from '../lib/format';

const APP_NAV = [
  ['Operate', [['', 'Overview', LayoutDashboard, 'analytics.view'], ['orders', 'Orders', ShoppingBag, 'orders.view'], ['kitchen', 'Kitchen Display', ChefHat, 'orders.kitchen']]],
  ['Manage', [['menu', 'Menu', UtensilsCrossed, 'menu.view'], ['inventory', 'Inventory', Boxes, 'inventory.view'], ['platforms', 'Connected Platforms', Plug, 'integrations.manage'],
    ['branches', 'Branches', Building2, 'branches.manage'], ['staff', 'Staff', Users, 'staff.manage']]],
  ['Business', [['analytics', 'Analytics', BarChart3, 'analytics.view'], ['subscription', 'Subscription', CreditCard, 'billing.manage'],
    ['settings', 'Settings', Settings], ['support', 'Support', LifeBuoy, 'support.use']]],
];
const ADMIN_NAV = [
  ['Platform', [['', 'Overview', LayoutDashboard], ['restaurants', 'Restaurants', Store], ['users', 'Users', Users], ['integrations', 'Integrations', Plug]]],
  ['Revenue', [['billing', 'Billing', Wallet], ['payments', 'Payments', Receipt]]],
  ['Operations', [['monitoring', 'API Monitoring', Activity], ['logs', 'Logs', FileText], ['support', 'Support', LifeBuoy], ['settings', 'Settings', Settings]]],
];

const initials = (name) => String(name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function Notifications({ data }) {
  const [open, setOpen] = useState(false);
  const read = useAction(() => api.post('/orders/notifications/read'), { success: '' });
  const unread = data?.unread || 0;
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} aria-label={`Notifications, ${unread} unread`} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100">
        <Bell className="size-5" />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="card animate-rise absolute right-0 z-30 mt-2 w-80 max-w-[90vw] shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-sm font-semibold">
            Notifications {unread > 0 && <button className="text-xs font-medium text-brand-700" onClick={() => read.mutate()}>Mark all read</button>}
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {!data?.items?.length && <li className="p-4 text-sm text-slate-500">No notifications yet.</li>}
            {data?.items?.map((n) => (
              <li key={n.id} className={`px-4 py-2.5 text-sm ${n.read_at ? 'text-slate-500' : 'bg-brand-50/40'}`}>
                <p className="font-medium">{n.title}</p>
                <p className="text-xs text-slate-500">{n.body} · {dateTime(n.created_at)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function DashboardLayout() {
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const isAdmin = pathname.startsWith('/admin');
  const restaurantUser = !isAdmin && !!user?.restaurantId;
  const live = useOrderAlerts(user, restaurantUser);
  const profile = useGet('/restaurant/profile', undefined, { enabled: restaurantUser, retry: false });
  const { sound, enable } = useAlerts();
  useEffect(() => setOpen(false), [pathname]);

  if (!user) return null;
  const base = isAdmin ? '/admin' : '/app';
  const groups = (isAdmin ? ADMIN_NAV : APP_NAV)
    .map(([group, items]) => [group, items.filter(([, , , p]) => !p || can(user, p))])
    .filter(([, items]) => items.length);
  const current = groups.flatMap(([, items]) => items).find(([path]) => pathname === (path ? `${base}/${path}` : base))?.[1];
  const newCount = live.data?.orders.filter((o) => o.status === 'new').length || 0;
  const restaurant = profile.data?.restaurant;
  const suspended = profile.error?.response?.data?.error?.code === 'SUSPENDED';
  const workspace = isAdmin ? 'Platform admin' : restaurant?.name || 'Your restaurant';

  return (
    <div className="min-h-screen lg:pl-64">
      {open && <div className="fixed inset-0 z-20 bg-ink/50 backdrop-blur-[2px] lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col bg-ink text-slate-400 transition-transform lg:translate-x-0 ${open ? '' : '-translate-x-full'}`}>
        <div className="flex h-14 items-center gap-2.5 px-5 text-[17px] font-semibold tracking-tight text-white"><img src="/favicon.svg" alt="" className="size-7" />OneOrder</div>
        <div className="mx-3 flex items-center gap-2.5 rounded-lg bg-white/5 p-2.5 ring-1 ring-white/10">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-500 text-xs font-semibold text-white">{initials(workspace)}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">{workspace}</p>
            <p className="truncate text-xs text-slate-500">{title(user.role)}</p>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-2">
          {groups.map(([group, items]) => (
            <div key={group} className="mt-3">
              <p className="mb-1 px-3 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{group}</p>
              {items.map(([path, label, Icon]) => (
                <NavLink key={path} end={!path} to={path ? `${base}/${path}` : base}
                  className={({ isActive }) => `relative flex items-center gap-3 rounded-lg px-3 py-[7px] text-[13px] font-medium transition ${isActive ? 'bg-white/10 text-white before:absolute before:top-2 before:bottom-2 before:-left-3 before:w-[3px] before:rounded-r before:bg-brand-500' : 'hover:bg-white/5 hover:text-slate-100'}`}>
                  <Icon className="size-4" />{label}
                  {path === 'orders' && newCount > 0 && <span className="ml-auto rounded-full bg-brand-500 px-1.5 text-[11px] font-semibold text-white">{newCount}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-2.5 border-t border-white/10 p-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">{initials(user.name)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <button aria-label="Sign out" title="Sign out" onClick={async () => { await logout(); navigate('/login'); }} className="rounded-lg p-2 hover:bg-white/10 hover:text-white">
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-slate-200/70 bg-white/85 px-4 backdrop-blur sm:px-8">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"><MenuIcon className="size-5" /></button>
          <span className="hidden truncate text-slate-500 sm:inline">{workspace}</span>
          <span className="hidden text-slate-300 sm:inline">/</span>
          <span className="truncate font-medium">{current}</span>
        </div>
        {restaurantUser && (
          <div className="flex items-center gap-1.5">
            {live.isError
              ? <span className="flex items-center gap-1 text-xs font-medium text-red-700"><BellOff className="size-4" />Updates paused</span>
              : <span className="mr-1 hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 md:flex"><span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />Live</span>}
            <button onClick={() => enable(!sound)} aria-pressed={sound} className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100">
              {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}<span className="hidden md:inline">{sound ? 'Alerts on' : 'Turn on alerts'}</span>
            </button>
            <Notifications data={live.data?.notifications} />
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1320px] p-4 sm:p-8">
        {restaurant?.status === 'pending' && <Alert className="mb-5">Your restaurant is awaiting approval. You can set up your menu and try demo orders; live connections unlock once approved.</Alert>}
        {restaurant?.status === 'rejected' && <Alert tone="red" className="mb-5">Your registration was not approved. {restaurant.status_reason} Contact support.</Alert>}
        {suspended ? <Alert tone="red">This restaurant account is suspended. Please contact support.</Alert> : <Suspense fallback={<Skeleton rows={6} />}><Outlet /></Suspense>}
      </main>
    </div>
  );
}
