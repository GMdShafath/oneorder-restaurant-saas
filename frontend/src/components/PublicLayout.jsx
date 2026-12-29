import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth, homeFor } from '../store/auth';

const LINKS = [['/features', 'Features'], ['/pricing', 'Pricing'], ['/how-it-works', 'How It Works'], ['/integrations', 'Integrations'], ['/about', 'About'], ['/contact', 'Contact']];

export default function PublicLayout() {
  const user = useAuth((s) => s.user);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const links = LINKS.map(([to, label]) => (
    <NavLink key={to} to={to} className={({ isActive }) => `text-sm font-medium ${isActive ? 'text-brand-700' : 'text-slate-600 hover:text-slate-900'}`}>{label}</NavLink>
  ));
  const actions = user
    ? <Link to={homeFor(user)} className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white">Open dashboard</Link>
    : (
      <>
        <Link to="/login" className="text-sm font-medium text-slate-700">Login</Link>
        <Link to="/register" className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700">Register</Link>
      </>
    );
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-semibold"><img src="/favicon.svg" alt="" className="size-7" />OneOrder</Link>
          <nav className="hidden gap-6 lg:flex">{links}</nav>
          <div className="hidden items-center gap-4 lg:flex">{actions}</div>
          <button className="p-2 lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>{open ? <X /> : <Menu />}</button>
        </div>
        {open && <nav className="flex flex-col gap-4 border-t border-slate-100 px-5 py-4 lg:hidden">{links}<div className="flex items-center gap-4">{actions}</div></nav>}
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="border-t border-slate-100 bg-canvas">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div>
            <p className="flex items-center gap-2 font-semibold"><img src="/favicon.svg" alt="" className="size-6" />OneOrder</p>
            <p className="mt-3 max-w-xs text-sm text-slate-500">One restaurant, many delivery channels, one dashboard.</p>
          </div>
          {[['Product', [['/features', 'Features'], ['/pricing', 'Pricing'], ['/integrations', 'Integrations']]], ['Company', [['/about', 'About'], ['/contact', 'Contact'], ['/how-it-works', 'How It Works']]], ['Account', [['/login', 'Login'], ['/register', 'Register']]]].map(([heading, items]) => (
            <div key={heading}>
              <p className="text-sm font-semibold">{heading}</p>
              <ul className="mt-3 space-y-2">{items.map(([to, label]) => <li key={to}><Link to={to} className="text-sm text-slate-500 hover:text-ink">{label}</Link></li>)}</ul>
            </div>
          ))}
        </div>
        <p className="border-t border-slate-200/70 px-4 py-5 text-center text-xs text-slate-500">© {new Date().getFullYear()} OneOrder. Swiggy, Zomato and Magicpin are trademarks of their owners; OneOrder is not affiliated with them.</p>
      </footer>
    </div>
  );
}
