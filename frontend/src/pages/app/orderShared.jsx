import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Printer } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth, can } from '../../store/auth';
import { Badge, Button, Load, Modal, Platform, useAction, useGet } from '../../components/ui';
import { confirmAction } from '../../store/ui';
import { dateTime, inr, title, platformOf } from '../../lib/format';

const NEXT = {
  new: [['accept', 'Accept', 'success'], ['reject', 'Reject', 'danger']],
  accepted: [['prepare', 'Start preparing', 'primary']],
  preparing: [['ready', 'Mark ready', 'success']],
  ready: [['complete', 'Mark completed', 'secondary']],
};

export function OrderActions({ order, size = 'sm' }) {
  const user = useAuth((s) => s.user);
  const act = useAction((action) => api.post(`/orders/${order.id}/${action}`), { success: 'Order updated' });
  const allowed = (NEXT[order.status] || []).filter(([a]) => can(user, 'orders.manage') || ['prepare', 'ready'].includes(a));
  const run = async (action) => {
    if (action === 'reject' && !(await confirmAction({ title: 'Reject this order?', message: `${order.order_number} will be rejected. This cannot be undone.`, confirmLabel: 'Reject order', danger: true }))) return;
    act.mutate(action);
  };
  return (
    <div className="flex gap-2">
      {allowed.map(([action, label, variant]) => (
        <Button key={action} size={size} variant={variant} loading={act.isPending && act.variables === action} disabled={act.isPending} onClick={() => run(action)}>{label}</Button>
      ))}
    </div>
  );
}

export const DemoTag = ({ order }) => (order.is_mock ? <Badge tone="amber">DEMO</Badge> : null);

function Receipt({ order }) {
  return createPortal(
    <div>
      <p style={{ textAlign: 'center', fontWeight: 700 }}>{order.branch_name}</p>
      {!!order.is_mock && <p style={{ textAlign: 'center' }}>*** DEMO ORDER - NOT REAL ***</p>}
      <p>{order.order_number}<br />{platformOf(order.provider).label} #{order.provider_order_id}<br />{dateTime(order.placed_at)}</p>
      <hr />
      {order.items.map((i, n) => <p key={n}>{i.quantity} x {i.name}{i.unit_price != null && ` - ${inr(i.quantity * i.unit_price)}`}{i.notes && <><br />({i.notes})</>}</p>)}
      <hr />
      {order.total != null && <p style={{ fontWeight: 700 }}>TOTAL {inr(order.total)}</p>}
      {order.notes && <p>Note: {order.notes}</p>}
    </div>,
    document.getElementById('print-root'),
  );
}

function printRoot() {
  let el = document.getElementById('print-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'print-root';
    document.body.appendChild(el);
  }
}

export function OrderModal({ id, onClose }) {
  const query = useGet(`/orders/${id}`, undefined, { refetchInterval: 10000 });
  const [printing, setPrinting] = useState(false);
  const print = () => {
    printRoot();
    flushSync(() => setPrinting(true));
    window.print();
    setPrinting(false);
  };
  return (
    <Modal title="Order details" onClose={onClose} wide>
      <Load query={query}>
        {({ order }) => (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-base font-semibold">{order.order_number}</p>
                <p className="text-slate-500">{order.branch_name} · {dateTime(order.placed_at)}</p>
              </div>
              <div className="flex items-center gap-2"><DemoTag order={order} /><Platform id={order.provider} /><Badge status={order.status} /></div>
            </div>
            <p className="text-slate-500">Platform order ID: {order.provider_order_id}</p>
            {(order.customer_name || order.customer_phone) && <p>Customer: {order.customer_name} {order.customer_phone}</p>}
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {order.items.map((i, n) => (
                <li key={n} className="flex justify-between gap-3 px-3 py-2">
                  <span><b>{i.quantity}×</b> {i.name}{i.notes && <span className="block text-xs text-amber-700">{i.notes}</span>}</span>
                  {i.unit_price != null && <span className="tabular-nums">{inr(i.quantity * i.unit_price)}</span>}
                </li>
              ))}
              {order.total != null && <li className="flex justify-between bg-slate-50 px-3 py-2 font-semibold"><span>Total</span><span>{inr(order.total)}</span></li>}
            </ul>
            {order.notes && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">{order.notes}</p>}
            <div>
              <p className="mb-1 font-medium">History</p>
              <ul className="space-y-1 text-slate-600">
                {order.history.map((h, n) => <li key={n}>{dateTime(h.created_at)} — {title(h.to_status)}{h.user_name ? ` by ${h.user_name}` : ''}{h.note ? ` (${h.note})` : ''}</li>)}
              </ul>
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4">
              <Button variant="secondary" onClick={print}><Printer className="size-4" />Print receipt</Button>
              <OrderActions order={order} size="md" />
            </div>
            {printing && <Receipt order={order} />}
          </div>
        )}
      </Load>
    </Modal>
  );
}
