import { useDeferredValue, useState } from 'react';
import { Search } from 'lucide-react';
import { keepPreviousData } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from '../../hooks/useLive';
import { Button, Card, Load, PageHeader, Platform, Select, Table, Badge, useGet } from '../../components/ui';
import { dateTime, inr, platformOptions, title } from '../../lib/format';
import { DemoTag, OrderActions, OrderModal } from './orderShared';

const STATUSES = ['new', 'accepted', 'preparing', 'ready', 'completed', 'rejected', 'cancelled'];

export default function Orders() {
  const [url] = useSearchParams();
  const [filter, setFilter] = useState({ status: url.get('status') || '', provider: '', search: '', page: 1 });
  const live = useLiveQuery();
  const counts = (live.data?.orders || []).reduce((all, x) => ({ ...all, [x.status]: (all[x.status] || 0) + 1 }), {});
  const [openId, setOpenId] = useState(null);
  const search = useDeferredValue(filter.search);
  const params = Object.fromEntries(Object.entries({ ...filter, search }).filter(([, v]) => v));
  const query = useGet('/orders', params, { refetchInterval: 10000, placeholderData: keepPreviousData });
  const set = (key) => (e) => setFilter({ ...filter, [key]: e.target.value, page: 1 });

  return (
    <>
      <PageHeader title="Orders" subtitle="All platforms in one place. Updates automatically." />
      <Card pad={false}>
        <div role="tablist" aria-label="Order status" className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3">
          {['', ...STATUSES].map((s) => (
            <button key={s} role="tab" aria-selected={filter.status === s} onClick={() => setFilter({ ...filter, status: s, page: 1 })}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-3 text-[13px] font-medium whitespace-nowrap ${filter.status === s ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink'}`}>
              {s ? title(s) : 'All orders'}
              {counts[s] > 0 && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-700">{counts[s]}</span>}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" />
            <input className="input !pl-9" placeholder="Search order number" aria-label="Search order number" value={filter.search} onChange={set('search')} />
          </div>
          <Select aria-label="Platform" value={filter.provider} onChange={set('provider')} options={[['', 'All platforms'], ...platformOptions([...(live.data?.orders || []), ...(query.data?.orders || [])])]} />
        </div>
        <Load query={query}>
          {({ orders, total, page, pageSize }) => (
            <>
              <Table rows={orders} empty="No orders match. New orders appear here automatically." columns={[
                ['Order', (o) => (
                  <button className="text-left font-medium text-brand-700 hover:underline" onClick={() => setOpenId(o.id)}>
                    <span className="whitespace-nowrap">#{o.order_number.split('-')[1]}</span><span className="block text-xs font-normal whitespace-nowrap text-slate-500">{dateTime(o.placed_at)} · {o.branch_name}</span>
                  </button>
                )],
                ['Platform', (o) => <span className="flex items-center gap-2"><Platform id={o.provider} /><DemoTag order={o} /></span>],
                ['Customer', (o) => o.customer_name || '—'],
                ['Items', (o) => o.items.map((i) => `${i.quantity}× ${i.name}`).join(', '), 'min-w-40 max-w-64 text-slate-600'],
                ['Amount', (o) => inr(o.total), 'tabular-nums whitespace-nowrap'],
                ['Status', (o) => <Badge status={o.status} />],
                ['Actions', (o) => <div className="flex gap-2"><OrderActions order={o} /><Button size="sm" variant="ghost" onClick={() => setOpenId(o.id)}>Details</Button></div>],
              ]} />
              {total > pageSize && (
                <div className="flex items-center justify-between border-t border-slate-100 p-3 text-sm text-slate-500">
                  <span>{total} orders · page {page} of {Math.ceil(total / pageSize)}</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setFilter({ ...filter, page: page - 1 })}>Previous</Button>
                    <Button size="sm" variant="secondary" disabled={page * pageSize >= total} onClick={() => setFilter({ ...filter, page: page + 1 })}>Next</Button>
                  </div>
                </div>
              )}
            </>
          )}
        </Load>
      </Card>
      {openId && <OrderModal id={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}
