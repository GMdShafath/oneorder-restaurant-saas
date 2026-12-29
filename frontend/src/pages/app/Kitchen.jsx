import { useEffect, useState } from 'react';
import { Maximize2, Timer } from 'lucide-react';
import { useLiveQuery } from '../../hooks/useLive';
import { Badge, Button, Empty, Load, PageHeader, Platform, Select } from '../../components/ui';
import { dateTime, duration, minutesSince, platformOptions } from '../../lib/format';
import { DemoTag, OrderActions } from './orderShared';

const COLUMNS = [['new', 'Waiting for acceptance'], ['accepted', 'To cook'], ['preparing', 'Preparing'], ['ready', 'Ready']];
const EDGE = { new: 'border-t-blue-500', accepted: 'border-t-violet-500', preparing: 'border-t-amber-500', ready: 'border-t-emerald-500' };

function Ticket({ order, now }) {
  const minutes = minutesSince(order.placed_at, now);
  const late = order.status !== 'ready' && minutes >= 20;
  return (
    <article className={`card animate-rise border-t-4 p-4 ${EDGE[order.status]} ${late ? '!shadow-[0_0_0_2px_#f87171]' : ''}`}>
      <header className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xl font-bold tracking-tight">#{order.order_number.split('-')[1]}</p>
          <Platform id={order.provider} />
        </div>
        <div className="text-right">
          <p className={`flex items-center justify-end gap-1 text-base font-semibold whitespace-nowrap tabular-nums ${late ? 'text-red-700' : minutes >= 12 ? 'text-amber-700' : ''}`}>
            <Timer className="size-4" />{duration(minutes)}{late && <span className="sr-only"> (late)</span>}
          </p>
          <p className="text-xs text-slate-500">{dateTime(order.placed_at)}</p>
          <DemoTag order={order} />
        </div>
      </header>
      <ul className="my-3 space-y-2 border-y border-slate-100 py-3">
        {order.items.map((i, n) => (
          <li key={n} className="text-base">
            <b className="mr-2 inline-flex min-w-7 justify-center rounded-md bg-slate-100 px-1 tabular-nums">{i.quantity}</b>{i.name}
            {i.notes && <span className="block rounded bg-amber-50 px-2 text-sm text-amber-800">{i.notes}</span>}
          </li>
        ))}
      </ul>
      {order.notes && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">{order.notes}</p>}
      <OrderActions order={order} size="md" />
    </article>
  );
}

export default function Kitchen() {
  const query = useLiveQuery();
  const [now, setNow] = useState(Date.now());
  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <PageHeader title="Kitchen Display" subtitle="Timers count from when the order was placed.">
        <Select aria-label="Platform" value={provider} onChange={(e) => setProvider(e.target.value)} options={[['', 'All platforms'], ...platformOptions(query.data?.orders)]} />
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} options={[['', 'All stages'], ...COLUMNS]} />
        <Button variant="secondary" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}>
          <Maximize2 className="size-4" />Full screen
        </Button>
      </PageHeader>
      <Load query={query}>
        {({ orders }) => {
          const shown = orders.filter((o) => (!provider || o.provider === provider) && (!status || o.status === status));
          if (!shown.length) return <div className="card"><Empty title="All caught up">New orders appear here on their own.</Empty></div>;
          return (
            <div className={`grid items-start gap-4 ${status ? '' : 'md:grid-cols-2 xl:grid-cols-4'}`}>
              {COLUMNS.filter(([key]) => !status || key === status).map(([key, label]) => {
                const list = shown.filter((o) => o.status === key);
                return (
                  <section key={key} className={`rounded-2xl bg-slate-200/40 p-3 ${status ? 'grid gap-3 md:grid-cols-2 xl:grid-cols-3' : 'space-y-3'}`}>
                    <h2 className="col-span-full flex items-center gap-2 text-sm font-semibold">{label} <Badge status={key}>{list.length}</Badge></h2>
                    {!list.length && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-400">Nothing here</p>}
                    {list.map((o) => <Ticket key={o.id} order={o} now={now} />)}
                  </section>
                );
              })}
            </div>
          );
        }}
      </Load>
    </>
  );
}
