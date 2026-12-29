import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, CreditCard, Download, IndianRupee, LifeBuoy, ShoppingBag, Store, Users as UsersIcon, XCircle } from 'lucide-react';
import { api, download, errorMessage } from '../../lib/api';
import { Alert, Avatar, Badge, Button, Card, FormSection, Input, Load, Modal, PageHeader, Platform, SearchInput, Segmented, Select, Stat, Table, useAction, useForm, useGet } from '../../components/ui';
import ChartCard from '../../components/charts';
import { confirmAction, toast } from '../../store/ui';
import { dateTime, day, inr, title } from '../../lib/format';
import { Ticket, TicketTable } from '../app/Account';

const Report = ({ kind }) => (
  <Button variant="secondary" onClick={() => download(`/admin/reports/${kind}`, `${kind}.csv`).catch((e) => toast(errorMessage(e), 'error'))}><Download className="size-4" />Export CSV</Button>
);

/** A page that is just one table from one endpoint. */
function ListPage({ heading, subtitle, url, field, columns, actions, note, tabs }) {
  const query = useGet(url);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('');
  const all = query.data?.[field] || [];
  const needle = search.trim().toLowerCase();
  const matches = (row) => (!tab || row.status === tab) && (!needle || Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(needle)));
  return (
    <>
      <PageHeader title={heading} subtitle={subtitle}>{actions}</PageHeader>
      {note}
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SearchInput className="min-w-48 flex-1" placeholder={`Search ${heading.toLowerCase()}`} aria-label={`Search ${heading.toLowerCase()}`} value={search} onChange={(e) => setSearch(e.target.value)} />
          {tabs && <Segmented label="Status" value={tab} onChange={setTab} options={[['', 'All'], ...tabs.map((t) => [t, title(t), all.filter((r) => r.status === t).length])]} />}
        </div>
        <Load query={query}>{(d) => <Table rows={d[field].filter(matches)} empty={d[field].length ? 'Nothing matches' : 'Nothing here yet'} columns={columns} />}</Load>
      </Card>
    </>
  );
}

export function AdminOverview() {
  const query = useGet('/admin/overview', undefined, { refetchInterval: 30000 });
  return (
    <>
      <PageHeader title="Platform overview" subtitle="Restaurants, revenue and system health." />
      <Load query={query}>
        {({ totals, monthly, cronLastRun }) => {
          const stale = !cronLastRun || Date.now() - new Date(cronLastRun).getTime() > 10 * 60000;
          return (
            <div className="space-y-4">
              {stale && <Alert>Cron has {cronLastRun ? `not run since ${dateTime(cronLastRun)}` : 'never run'}. Check the cPanel Cron Job.</Alert>}
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                <Stat label="Restaurants" value={totals.restaurants} note={`${totals.pending} awaiting approval`} icon={Store} tone="blue" />
                <Stat label="Subscription revenue" value={inr(totals.revenue)} icon={IndianRupee} tone="green" />
                <Stat label="Active subscriptions" value={totals.active_subscriptions} icon={CreditCard} tone="violet" />
                <Stat label="Users" value={totals.users} icon={UsersIcon} tone="gray" />
                <Stat label="Real orders" value={totals.orders} icon={ShoppingBag} tone="blue" />
                <Stat label="Open tickets" value={totals.open_tickets} icon={LifeBuoy} tone="amber" />
                <Stat label="Failed events" value={totals.failed_events} icon={XCircle} tone="red" />
                <Stat label="Pending approvals" value={totals.pending} icon={AlertTriangle} tone="amber" note={<Link to="/admin/restaurants" className="font-semibold text-brand-700">Review restaurants</Link>} />
              </div>
              <ChartCard title="Subscription revenue by month" data={monthly.map((m) => ({ month: m.month, amount: Number(m.amount) }))} x="month" y="amount" yLabel="Revenue" format={inr} />
            </div>
          );
        }}
      </Load>
    </>
  );
}

function Extend({ restaurant, onClose }) {
  const plans = useGet('/admin/plans');
  const [v, bind] = useForm({ planId: '', days: 30 });
  const save = useAction(() => api.post(`/admin/restaurants/${restaurant.id}/subscription`, { planId: v.planId || plans.data.plans[0].id, days: v.days }), { onSuccess: onClose });
  return (
    <Modal title={`Grant access · ${restaurant.name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Select label="Plan" {...bind('planId')} options={(plans.data?.plans || []).map((p) => [p.id, p.name])} />
        <Input label="Days to add" type="number" min="1" max="730" required {...bind('days')} />
        <Button type="submit" className="w-full" disabled={!plans.data} loading={save.isPending}>Apply</Button>
      </form>
    </Modal>
  );
}

export function Restaurants() {
  const [extending, setExtending] = useState(null);
  const act = useAction(({ id, action, reason }) => api.post(`/admin/restaurants/${id}/${action}`, { reason }));
  const run = async (r, action) => {
    const risky = action === 'reject' || action === 'suspend';
    if (risky && !(await confirmAction({ title: `${title(action)} ${r.name}?`, message: 'Live platform connections are disconnected and the owner is emailed.', danger: true, confirmLabel: title(action) }))) return;
    act.mutate({ id: r.id, action });
  };
  return (
    <>
      <ListPage heading="Restaurants" subtitle="Approve, suspend and grant access." tabs={['pending', 'approved', 'suspended', 'rejected']} url="/admin/restaurants" field="restaurants" actions={<Report kind="restaurants" />} columns={[
        ['Restaurant', (r) => <span className="flex items-center gap-3"><Avatar name={r.name} /><span className="font-medium">{r.name}<span className="block text-xs font-normal text-slate-500">{r.city}, {r.state}{r.fssai_number ? ` · FSSAI ${r.fssai_number}` : ''}</span></span></span>],
        ['Owner', (r) => <span>{r.owner_name}<span className="block text-xs text-slate-500">{r.email} · {r.mobile}</span></span>],
        ['Plan', (r) => <span>{r.plan_name} <Badge status={r.subscription_status} /><span className="block text-xs text-slate-500">until {day(r.current_period_end)}</span></span>],
        ['Status', (r) => <Badge status={r.status} />],
        ['Actions', (r) => (
          <div className="flex flex-wrap gap-1">
            {r.status === 'pending' && <><Button size="sm" variant="success" onClick={() => run(r, 'approve')}>Approve</Button><Button size="sm" variant="danger" onClick={() => run(r, 'reject')}>Reject</Button></>}
            {r.status === 'approved' && <Button size="sm" variant="danger" onClick={() => run(r, 'suspend')}>Suspend</Button>}
            {(r.status === 'suspended' || r.status === 'rejected') && <Button size="sm" variant="secondary" onClick={() => run(r, 'reactivate')}>Reactivate</Button>}
            <Button size="sm" variant="ghost" onClick={() => setExtending(r)}>Grant access</Button>
          </div>
        )],
      ]} />
      {extending && <Extend restaurant={extending} onClose={() => setExtending(null)} />}
    </>
  );
}

export function Users() {
  const set = useAction(({ id, status }) => api.post(`/admin/users/${id}/status`, { status }));
  return (
    <ListPage heading="Users" subtitle="Everyone with a login." tabs={['active', 'suspended']} url="/admin/users" field="users" actions={<Report kind="users" />} columns={[
      ['User', (u) => <span className="flex items-center gap-3"><Avatar name={u.name} /><span className="font-medium">{u.name}<span className="block text-xs font-normal text-slate-500">{u.email}</span></span></span>],
      ['Role', (u) => title(u.role)], ['Restaurant', (u) => u.restaurant_name || '—'], ['Status', (u) => <Badge status={u.status} />], ['Last login', (u) => dateTime(u.last_login_at)],
      ['Actions', (u) => (u.role === 'super_admin' ? '—' : (
        <Button size="sm" variant={u.status === 'active' ? 'danger' : 'secondary'} onClick={() => set.mutate({ id: u.id, status: u.status === 'active' ? 'suspended' : 'active' })}>
          {u.status === 'active' ? 'Suspend' : 'Reactivate'}
        </Button>
      ))],
    ]} />
  );
}

export function AdminIntegrations() {
  const settings = useGet('/admin/settings');
  const save = useAction((body) => api.put('/admin/settings', body), { success: 'Saved' });
  return (
    <ListPage heading="Integrations" url="/admin/integrations" field="integrations"
      note={(
        <Card title="Providers available to restaurants" className="mb-4">
          <div className="flex flex-wrap gap-5">
            {['swiggy', 'zomato', 'magicpin', 'website', 'other'].map((p) => (
              <label key={p} className="flex items-center gap-2">
                <input type="checkbox" checked={settings.data?.settings[`provider_${p}_enabled`] === '1'} disabled={!settings.data}
                  onChange={(e) => save.mutate({ [`provider_${p}_enabled`]: e.target.checked ? '1' : '0' })} />
                {p === 'other' ? <span className="text-sm font-medium">Other apps</span> : <Platform id={p} />}
              </label>
            ))}
          </div>
        </Card>
      )}
      columns={[
        ['Restaurant', (i) => i.restaurant_name], ['Platform', (i) => <Platform id={i.provider} />], ['Mode', (i) => title(i.mode)], ['Status', (i) => <Badge status={i.status} />],
        ['Last sync', (i) => dateTime(i.last_sync_at)], ['Last error', (i) => <span className="text-red-700">{i.last_error || ''}</span>],
      ]} />
  );
}

function PlanForm({ plan }) {
  const [v, bind, setV] = useForm({
    name: plan.name, priceMonthly: plan.price_monthly, priceAnnual: plan.price_annual, maxBranches: plan.max_branches,
    maxStaff: plan.max_staff, trialDays: plan.trial_days, isActive: !!plan.is_active,
  });
  const save = useAction(() => api.put(`/admin/plans/${plan.id}`, v));
  return (
    <Card title={plan.name}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {[['name', 'Name', 'text'], ['priceMonthly', 'Monthly price (₹)', 'number'], ['priceAnnual', 'Annual price (₹)', 'number'], ['maxBranches', 'Branch limit', 'number'], ['maxStaff', 'Staff limit', 'number'], ['trialDays', 'Trial days', 'number']].map(([k, label, type]) => (
          <Input key={k} label={label} type={type} min={type === 'number' ? 0 : undefined} required {...bind(k)} />
        ))}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />Offered to customers</label>
        <Button type="submit" loading={save.isPending}>Save plan</Button>
      </form>
    </Card>
  );
}

export function Billing() {
  const query = useGet('/admin/plans');
  return (
    <>
      <PageHeader title="Billing" subtitle="Plan pricing and limits. Grant individual access from the Restaurants page." />
      <Load query={query}>{({ plans }) => <div className="grid gap-4 lg:grid-cols-3">{plans.map((p) => <PlanForm key={p.id} plan={p} />)}</div>}</Load>
    </>
  );
}

export const Payments = () => (
  <ListPage heading="Payments" url="/admin/payments" field="payments" actions={<Report kind="payments" />} columns={[
    ['Date', (y) => dateTime(y.created_at)], ['Restaurant', (y) => y.restaurant_name], ['Plan', (y) => `${y.plan_name} (${y.billing_cycle})`], ['Amount', (y) => inr(y.amount)],
    ['Status', (y) => <Badge status={y.status} />], ['Reference', (y) => <span className="text-xs">{y.razorpay_payment_id || y.razorpay_order_id}</span>], ['Invoice', (y) => y.invoice_number || '—'],
  ]} />
);

export function Monitoring() {
  const query = useGet('/admin/monitoring', undefined, { refetchInterval: 20000 });
  const retry = useAction((id) => api.post(`/admin/failed-events/${id}/retry`));
  return (
    <>
      <PageHeader title="API Monitoring" subtitle="Last 24 hours." />
      <Load query={query}>
        {({ api: stats, jobs, failed }) => (
          <div className="space-y-4">
            <Card title="Platform requests" pad={false}>
              <Table rows={stats} keyOf={(r) => r.provider + r.direction} empty="No traffic in the last 24 hours" columns={[
                ['Platform', (r) => <Platform id={r.provider} />], ['Direction', (r) => title(r.direction)], ['Requests', (r) => r.requests], ['Failures', (r) => r.failures], ['Avg. time', (r) => (r.avg_ms ? `${r.avg_ms} ms` : '—')],
              ]} />
            </Card>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <Stat label="Requests" value={stats.reduce((n, r) => n + Number(r.requests), 0)} icon={Activity} tone="blue" />
              <Stat label="Failed requests" value={stats.reduce((n, r) => n + Number(r.failures), 0)} icon={XCircle} tone="red" />
              <Stat label="Jobs in queue" value={jobs.filter((j) => j.status !== 'done').reduce((n, j) => n + Number(j.count), 0)} icon={AlertTriangle} tone="amber" />
              <Card title="Job queue">
                <div className="flex flex-wrap gap-2">{jobs.length ? jobs.map((j) => <Badge key={j.status} status={j.status}>{title(j.status)}: {j.count}</Badge>) : <span className="text-sm text-slate-500">Empty</span>}</div>
              </Card>
            </div>
            <Card title="Failed events" pad={false}>
              <Table rows={failed} empty="No failures" columns={[
                ['When', (f) => dateTime(f.created_at)], ['Type', (f) => f.type], ['Error', (f) => f.error],
                ['Action', (f) => (f.resolved_at ? <Badge tone="gray">Retried</Badge> : <Button size="sm" variant="secondary" onClick={() => retry.mutate(f.id)}>Retry</Button>)],
              ]} />
            </Card>
          </div>
        )}
      </Load>
    </>
  );
}

const LOG_COLUMNS = {
  webhooks: [['When', (l) => dateTime(l.received_at)], ['Source', (l) => l.source], ['Event', (l) => `${l.event_type} (${l.event_id})`], ['Status', (l) => <Badge status={l.status} />], ['Error', (l) => l.error || '—']],
  api: [['When', (l) => dateTime(l.created_at)], ['Restaurant', (l) => l.restaurant_name], ['Platform', (l) => <Platform id={l.provider} />], ['Action', (l) => `${l.direction} ${l.action}`], ['Result', (l) => <Badge tone={l.success ? 'green' : 'red'}>{l.success ? 'OK' : 'Failed'}</Badge>], ['Message', (l) => l.message || '—']],
  errors: [['When', (l) => dateTime(l.created_at)], ['Source', (l) => l.source], ['Request', (l) => l.request || '—'], ['Message', (l) => l.message]],
  audit: [['When', (l) => dateTime(l.created_at)], ['User', (l) => l.user_email || '—'], ['Action', (l) => l.action], ['Target', (l) => (l.entity ? `${l.entity} ${l.entity_id || ''}` : '—')], ['IP', (l) => l.ip]],
};

export function Logs() {
  const [kind, setKind] = useState('webhooks');
  const query = useGet(`/admin/logs/${kind}`);
  return (
    <>
      <PageHeader title="Logs" subtitle="Most recent 200 entries.">
        <Segmented label="Log type" value={kind} onChange={setKind} options={[['webhooks', 'Webhooks'], ['api', 'Integrations'], ['errors', 'Errors'], ['audit', 'Audit']]} />
      </PageHeader>
      <Card pad={false}><Load query={query}>{({ logs }) => <Table rows={logs} columns={LOG_COLUMNS[kind]} />}</Load></Card>
    </>
  );
}

export function AdminSupport() {
  const [open, setOpen] = useState(null);
  const query = useGet('/admin/tickets');
  return (
    <>
      <PageHeader title="Support requests" />
      <Card pad={false}><Load query={query}>{({ tickets }) => <TicketTable admin tickets={tickets} onOpen={setOpen} />}</Load></Card>
      {open && <Ticket admin base="/admin/tickets" id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function SettingsForm({ settings }) {
  const [v, bind] = useForm({ poll_interval_seconds: settings.poll_interval_seconds, support_email: settings.support_email });
  const save = useAction(() => api.put('/admin/settings', v));
  return (
    <FormSection title="Platform settings" description="Applies to every restaurant on this installation.">
      <form className="max-w-sm space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Input label="Live update interval (seconds)" type="number" min="5" max="120" required hint="Longer intervals use less hosting CPU." {...bind('poll_interval_seconds')} />
        <Input label="Public support email" type="email" {...bind('support_email')} />
        <Button type="submit" loading={save.isPending}>Save</Button>
      </form>
    </FormSection>
  );
}

export function AdminSettings() {
  const query = useGet('/admin/settings');
  return (
    <>
      <PageHeader title="Settings" />
      <Load query={query}>{({ settings }) => <SettingsForm settings={settings} />}</Load>
    </>
  );
}
