import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Check, IndianRupee, Receipt, ShoppingBag, XCircle } from 'lucide-react';
import { useAuth, can } from '../../store/auth';
import { useLiveQuery } from '../../hooks/useLive';
import { Alert, Badge, Card, Empty, Load, PageHeader, Platform, Stat, useGet } from '../../components/ui';
import ChartCard from '../../components/charts';
import { duration, inr, minutesSince, platformOf } from '../../lib/format';
import { OrderActions } from './orderShared';

const ist = (offsetDays = 0) => new Date(Date.now() + 330 * 60000 - offsetDays * 86400000).toISOString().slice(0, 10);
const PIPELINE = [['new', 'New', 'bg-blue-500'], ['accepted', 'Accepted', 'bg-violet-500'], ['preparing', 'Preparing', 'bg-amber-500'], ['ready', 'Ready', 'bg-emerald-500'], ['completed', 'Completed', 'bg-slate-400']];

function Delta({ now, before }) {
  if (!before) return <span>No sales yesterday to compare</span>;
  const change = Math.round(((now - before) / before) * 100);
  const Icon = change >= 0 ? ArrowUpRight : ArrowDownRight;
  return <span className="flex items-center gap-1"><span className={`flex items-center font-semibold ${change >= 0 ? 'text-emerald-700' : 'text-red-700'}`}><Icon className="size-3.5" />{Math.abs(change)}%</span> vs yesterday</span>;
}

function Onboarding() {
  const query = useGet('/restaurant/onboarding');
  const data = query.data;
  if (!data || data.completed === data.steps.length) return null;
  const next = data.steps.filter((s) => !s.done);
  return (
    <div className="card mb-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Finish setting up</h2>
          <p className="text-xs text-slate-500">{data.completed} of {data.steps.length} steps complete</p>
        </div>
        <div className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={data.completed} aria-valuemax={data.steps.length}>
          <div className="h-full rounded-full bg-brand-600" style={{ width: `${(data.completed / data.steps.length) * 100}%` }} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {next.map((s) => (
          <Link key={s.key} to={s.link} className="group flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium ring-1 ring-slate-200 ring-inset hover:bg-slate-50">
            {s.label}<ArrowRight className="size-3.5 text-slate-400 transition group-hover:translate-x-0.5" />
          </Link>
        ))}
        {data.steps.filter((s) => s.done).map((s) => (
          <span key={s.key} className="flex items-center gap-1.5 px-2 py-2 text-[13px] text-slate-400"><Check className="size-3.5 text-emerald-600" />{s.label}</span>
        ))}
      </div>
    </div>
  );
}

function LiveOrders() {
  const user = useAuth((s) => s.user);
  const live = useLiveQuery();
  const orders = (live.data?.orders || []).slice(0, 6);
  return (
    <Card title="Active orders" subtitle="Oldest first" pad={false} actions={<Link to="/app/orders" className="text-xs font-semibold text-brand-700 hover:underline">View all</Link>}>
      {!orders.length ? <Empty title="No active orders">New orders appear here automatically.</Empty> : (
        <ul className="divide-y divide-slate-100">
          {orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
              <div className="w-28 shrink-0">
                <p className="text-sm font-semibold">#{o.order_number.split('-')[1]}</p>
                <p className="text-xs text-slate-500">{duration(minutesSince(o.placed_at))} ago</p>
              </div>
              <div className="min-w-40 flex-1">
                <div className="flex items-center gap-2"><Platform id={o.provider} />{!!o.is_mock && <Badge tone="amber">DEMO</Badge>}</div>
                <p className="truncate text-xs text-slate-500">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</p>
              </div>
              <p className="w-20 text-right text-sm font-semibold tabular-nums">{o.total != null && inr(o.total)}</p>
              <div className="w-24"><Badge status={o.status} /></div>
              {can(user, 'orders.kitchen') && <div className="flex w-44 justify-end"><OrderActions order={o} /></div>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function Overview() {
  const user = useAuth((s) => s.user);
  const [demo, setDemo] = useState(undefined);
  const query = useGet('/analytics/overview', demo === undefined ? {} : { includeDemo: demo }, { refetchInterval: 15000 });
  const included = demo ?? query.data?.demoIncluded ?? false;
  const yesterday = useGet('/analytics/summary', { from: ist(1), to: ist(1), includeDemo: included }, { enabled: !!query.data });
  const hello = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening';
  const date = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <PageHeader title={`${hello}, ${user.name.split(' ')[0]}`} subtitle={`${date} · today's performance`}>
        <label className="card flex h-9 items-center gap-2 px-3 text-sm font-medium">
          <input type="checkbox" className="accent-brand-600" checked={included} onChange={(e) => setDemo(e.target.checked)} />Include demo orders
        </label>
      </PageHeader>
      {can(user, 'restaurant.manage') && <Onboarding />}
      <Load query={query} rows={6}>
        {(d) => {
          const sold = d.platforms.reduce((sum, p) => sum + p.sales, 0);
          return (
            <div className="space-y-5">
              {d.demoIncluded && d.totalOrders > 0 && <Alert>These figures include demo orders. They are not real sales.</Alert>}
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                <Stat label="Sales today" value={inr(d.money.grossOrderValue)} icon={IndianRupee} tone="green" note={<Delta now={d.money.grossOrderValue} before={yesterday.data?.money.grossOrderValue} />} />
                <Stat label="Orders" value={d.totalOrders} icon={ShoppingBag} tone="blue" note={`${d.statusCounts.completed} completed`} />
                <Stat label="Average order value" value={inr(d.money.averageOrderValue)} icon={Receipt} tone="violet" note="Accepted orders" />
                <Stat label="Cancelled" value={d.statusCounts.cancelled} icon={XCircle} tone="red" note={`${d.statusCounts.rejected} rejected`} />
              </div>

              <div className="card grid grid-cols-2 divide-slate-100 sm:grid-cols-5 sm:divide-x">
                {PIPELINE.map(([key, label, dot]) => (
                  <Link key={key} to={`/app/orders?status=${key}`} className="px-5 py-4 transition first:rounded-l-xl last:rounded-r-xl hover:bg-slate-50">
                    <p className="flex items-center gap-2 text-[13px] font-medium text-slate-500"><span className={`size-2 rounded-full ${dot}`} />{label}</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{d.statusCounts[key]}</p>
                  </Link>
                ))}
              </div>

              {can(user, 'orders.view') && <LiveOrders />}

              <div className="grid gap-5 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <ChartCard title="Orders by hour" data={d.hours} x="hour" y="orders" yLabel="Orders" tickFormat={(h) => `${String(h).padStart(2, '0')}:00`} />
                </div>
                <Card title="Sales by platform">
                  {!d.platforms.length ? <Empty title="No orders yet today" /> : (
                    <ul className="space-y-4">
                      {d.platforms.map((p) => (
                        <li key={p.provider}>
                          <div className="flex items-center justify-between text-sm"><Platform id={p.provider} /><span className="font-semibold tabular-nums">{inr(p.sales)}</span></div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${platformOf(p.provider).color}`} style={{ width: `${sold ? (p.sales / sold) * 100 : 0}%` }} /></div>
                          <p className="mt-1 text-xs text-slate-500">{p.orders} orders · {sold ? Math.round((p.sales / sold) * 100) : 0}% of sales</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </div>
          );
        }}
      </Load>
    </>
  );
}
