import { useState } from 'react';
import { Download, IndianRupee, Receipt, ShoppingBag, Wallet } from 'lucide-react';
import { Alert, Button, Card, Empty, Load, PageHeader, Platform, Segmented, Select, Stat, Table, useGet } from '../../components/ui';
import ChartCard from '../../components/charts';
import { download, errorMessage } from '../../lib/api';
import { toast } from '../../store/ui';
import { inr, platformOf } from '../../lib/format';

const ist = (offsetDays = 0) => new Date(Date.now() + 330 * 60000 - offsetDays * 86400000).toISOString().slice(0, 10);

/** Rolls daily points up into weeks (starting Monday) or months. */
function bucket(daily, unit) {
  if (unit === 'day') return daily;
  const out = new Map();
  for (const d of daily) {
    const date = new Date(`${d.date}T00:00:00Z`);
    if (unit === 'week') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    const key = unit === 'week' ? date.toISOString().slice(0, 10) : d.date.slice(0, 7);
    const row = out.get(key) || { date: key, orders: 0, sales: 0 };
    row.orders += d.orders;
    row.sales += d.sales;
    out.set(key, row);
  }
  return [...out.values()];
}

const PRESETS = [['0', 'Today'], ['6', '7 days'], ['29', '30 days'], ['89', '90 days']];

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate font-medium">{r.label}</span><span className="shrink-0 tabular-nums">{r.text}</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${r.color || 'bg-brand-600'}`} style={{ width: `${(Math.max(0, r.value) / max) * 100}%` }} /></div>
          {r.note && <p className="mt-1 text-xs text-slate-500">{r.note}</p>}
        </li>
      ))}
    </ul>
  );
}

export default function Analytics() {
  const [range, setRange] = useState({ from: ist(29), to: ist(), branchId: '', includeDemo: '' });
  const [unit, setUnit] = useState('day');
  const params = Object.fromEntries(Object.entries(range).filter(([, v]) => v !== ''));
  const query = useGet('/analytics/summary', params);
  const branches = useGet('/restaurant/branches');
  const set = (key) => (e) => setRange({ ...range, [key]: e.target.value });
  const get = (type) => download(`/analytics/export.${type}`, `oneorder-${range.from}-to-${range.to}.${type}`, params).catch((e) => toast(errorMessage(e), 'error'));
  const preset = range.to === ist() ? PRESETS.find(([days]) => ist(Number(days)) === range.from)?.[0] : null;

  return (
    <>
      <PageHeader title="Analytics" subtitle="Sales, deductions and demand across your channels.">
        <Button variant="secondary" onClick={() => get('csv')}><Download className="size-4" />CSV</Button>
        <Button variant="secondary" onClick={() => get('pdf')}><Download className="size-4" />PDF</Button>
      </PageHeader>
      <div className="card mb-5 flex flex-wrap items-center gap-2 p-3">
        <Segmented label="Date range" value={preset} onChange={(days) => setRange({ ...range, from: ist(Number(days)), to: ist() })} options={PRESETS} />
        <input type="date" aria-label="From date" className="input !w-auto" value={range.from} max={range.to} onChange={set('from')} />
        <span className="text-slate-400">to</span>
        <input type="date" aria-label="To date" className="input !w-auto" value={range.to} min={range.from} onChange={set('to')} />
        <div className="flex flex-wrap gap-2 xl:ml-auto">
          <Select aria-label="Branch" value={range.branchId} onChange={set('branchId')} options={[['', 'All branches'], ...(branches.data?.branches || []).map((b) => [b.id, b.name])]} />
          <Select aria-label="Demo orders" value={range.includeDemo} onChange={set('includeDemo')} options={[['', 'Demo orders: automatic'], ['false', 'Real orders only'], ['true', 'Include demo orders']]} />
        </div>
      </div>
      <Load query={query} rows={8}>
        {(d) => (
          <div className="space-y-5">
            {d.demoIncluded && <Alert>Includes demo orders. These are not real sales.</Alert>}
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <Stat label="Gross order value" value={inr(d.money.grossOrderValue)} icon={IndianRupee} tone="green" />
              <Stat label="Estimated revenue" value={inr(d.money.estimatedRevenue)} icon={Wallet} tone="violet" note="Gross − commission − refunds" />
              <Stat label="Orders" value={d.totalOrders} icon={ShoppingBag} tone="blue" note={`${d.statusCounts.cancelled} cancelled · ${d.statusCounts.rejected} rejected`} />
              <Stat label="Average order value" value={inr(d.money.averageOrderValue)} icon={Receipt} tone="amber" />
            </div>

            <ChartCard title={`Sales by ${unit}`} data={bucket(d.daily, unit)} x="date" y="sales" yLabel="Sales" format={inr}
              controls={<Segmented label="Group by" value={unit} onChange={setUnit} options={[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']]} />} />

            <div className="grid gap-5 lg:grid-cols-2">
              <Card title="Where the money goes">
                <Bars rows={[
                  { key: 'gross', label: 'Gross order value', value: d.money.grossOrderValue, text: inr(d.money.grossOrderValue) },
                  { key: 'commission', label: 'Platform commission', value: d.money.platformCommission, text: inr(d.money.platformCommission), color: 'bg-amber-500', note: d.money.commissionIsEstimate ? 'Partly estimated from your commission %' : 'As reported' },
                  { key: 'refunds', label: 'Refunds', value: d.money.refunds, text: inr(d.money.refunds), color: 'bg-red-500' },
                  { key: 'estimated', label: 'Estimated revenue', value: d.money.estimatedRevenue, text: inr(d.money.estimatedRevenue), color: 'bg-emerald-600' },
                ]} />
                <p className="mt-4 flex justify-between border-t border-slate-100 pt-4 text-sm">
                  <span className="text-slate-600">Restaurant payout (reported)<span className="block text-xs text-slate-500">{d.money.payoutOrders} orders with payout data</span></span>
                  <b className="tabular-nums">{d.money.reportedPayout === null ? 'Not reported' : inr(d.money.reportedPayout)}</b>
                </p>
              </Card>
              <Card title="Platforms">
                {!d.platforms.length ? <Empty title="No orders in this period" /> : (
                  <Bars rows={d.platforms.map((p) => ({ key: p.provider, label: <Platform id={p.provider} />, value: p.sales, text: inr(p.sales), color: platformOf(p.provider).color, note: `${p.orders} orders` }))} />
                )}
              </Card>
              <ChartCard title="Orders by hour" data={d.hours} x="hour" y="orders" yLabel="Orders" tickFormat={(h) => `${String(h).padStart(2, '0')}:00`} />
              <Card title="Most ordered items">
                {!d.topItems.length ? <Empty title="No sales in this period" /> : (
                  <Bars rows={d.topItems.map((r) => ({ key: r.name, label: r.name, value: r.quantity, text: `${r.quantity} sold`, note: inr(r.sales) }))} />
                )}
              </Card>
            </div>
            <Card title="Branch performance" pad={false}>
              <Table rows={d.branches} keyOf={(r) => r.name} empty="No orders in this period" columns={[['Branch', (r) => <span className="font-medium">{r.name}</span>], ['Orders', (r) => r.orders], ['Sales', (r) => inr(r.sales)]]} />
            </Card>
          </div>
        )}
      </Load>
    </>
  );
}
