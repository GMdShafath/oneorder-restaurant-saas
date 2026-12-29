import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth, can, homeFor } from './store/auth';
import { refreshSession } from './lib/api';
import { Overlays, Skeleton } from './components/ui';
import DashboardLayout from './components/DashboardLayout';
import PublicLayout from './components/PublicLayout';
import { Home, Features, HowItWorks, Integrations, About, Pricing, Contact } from './pages/public/PublicPages';
import { Login, Register, VerifyEmail, ForgotPassword } from './pages/auth/AuthPages';
import Orders from './pages/app/Orders';
import Kitchen from './pages/app/Kitchen';

const page = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] || m.default })));
const Overview = page(() => import('./pages/app/Overview'));
const Analytics = page(() => import('./pages/app/Analytics'));
const Platforms = page(() => import('./pages/app/Platforms'));
const Menu = page(() => import('./pages/app/Menu'));
const Inventory = page(() => import('./pages/app/Inventory'));
const team = () => import('./pages/app/Team');
const Staff = page(team, 'Staff');
const Branches = page(team, 'Branches');
const account = () => import('./pages/app/Account');
const Subscription = page(account, 'Subscription');
const Settings = page(account, 'Settings');
const Support = page(account, 'Support');
const admin = () => import('./pages/admin/AdminPages');
const Admin = Object.fromEntries(['AdminOverview', 'Restaurants', 'Users', 'AdminIntegrations', 'Billing', 'Payments', 'Monitoring', 'Logs', 'AdminSupport', 'AdminSettings'].map((n) => [n, page(admin, n)]));

function Guard({ area, permission, children }) {
  const { ready, user } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="mx-auto max-w-md p-10"><Skeleton /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (area === 'admin' && user.role !== 'super_admin') return <Navigate to={homeFor(user)} replace />;
  if (area === 'app' && user.role === 'super_admin') return <Navigate to="/admin" replace />;
  if (permission && !can(user, permission)) return <Navigate to={homeFor(user)} replace />;
  return children;
}

const NotFound = () => (
  <div className="p-16 text-center">
    <p className="text-2xl font-semibold">Page not found</p>
    <Link to="/" className="mt-3 inline-block text-brand-700 underline">Go home</Link>
  </div>
);

export default function App() {
  const userId = useAuth((s) => s.user?.id);
  const client = useQueryClient();
  const { pathname } = useLocation();

  useEffect(() => { refreshSession().catch(() => useAuth.getState().clear()); }, []);
  // Never show one account's cached data to the next.
  useEffect(() => { if (!userId) client.clear(); }, [userId, client]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  const app = (path, element, permission) => <Route path={path} element={<Guard area="app" permission={permission}>{element}</Guard>} />;
  return (
    <>
      <Suspense fallback={<div className="p-8"><Skeleton /></div>}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/features" element={<Features />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/integrations" element={<Integrations />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
          </Route>
          <Route path="/app" element={<Guard area="app"><DashboardLayout /></Guard>}>
            {app('', <Overview />, 'analytics.view')}
            {app('orders', <Orders />, 'orders.view')}
            {app('kitchen', <Kitchen />, 'orders.kitchen')}
            {app('platforms', <Platforms />, 'integrations.manage')}
            {app('menu', <Menu />, 'menu.view')}
            {app('inventory', <Inventory />, 'inventory.view')}
            {app('analytics', <Analytics />, 'analytics.view')}
            {app('staff', <Staff />, 'staff.manage')}
            {app('branches', <Branches />, 'branches.manage')}
            {app('subscription', <Subscription />, 'billing.manage')}
            {app('settings', <Settings />)}
            {app('support', <Support />, 'support.use')}
          </Route>
          <Route path="/admin" element={<Guard area="admin"><DashboardLayout /></Guard>}>
            <Route index element={<Admin.AdminOverview />} />
            <Route path="restaurants" element={<Admin.Restaurants />} />
            <Route path="users" element={<Admin.Users />} />
            <Route path="integrations" element={<Admin.AdminIntegrations />} />
            <Route path="billing" element={<Admin.Billing />} />
            <Route path="payments" element={<Admin.Payments />} />
            <Route path="monitoring" element={<Admin.Monitoring />} />
            <Route path="logs" element={<Admin.Logs />} />
            <Route path="support" element={<Admin.AdminSupport />} />
            <Route path="settings" element={<Admin.AdminSettings />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <Overlays />
    </>
  );
}
