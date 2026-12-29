import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Download, MessageSquare } from 'lucide-react';
import { api, download, errorMessage } from '../../lib/api';
import { useAuth, can } from '../../store/auth';
import { Alert, Badge, Button, Card, Empty, Field, FormSection, Input, Load, Modal, PageHeader, Segmented, Table, useAction, useForm, useGet } from '../../components/ui';
import { confirmAction, toast } from '../../store/ui';
import { dateTime, day, inr } from '../../lib/format';
import { ImageField } from './Menu';

const loadCheckout = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve();
  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.onload = resolve;
  script.onerror = () => reject(new Error('Could not load the payment window'));
  return document.body.appendChild(script);
});

export function Subscription() {
  const user = useAuth((s) => s.user);
  const [cycle, setCycle] = useState('monthly');
  const query = useGet('/billing');
  const verify = useAction((body) => api.post('/billing/verify', body));
  const change = useAction(({ url, body }) => api.post(url, body));
  const pay = useAction(async (planId) => {
    const { data } = await api.post('/billing/checkout', { planId, cycle });
    await loadCheckout();
    new window.Razorpay({
      key: data.keyId, order_id: data.orderId, amount: data.amount, currency: data.currency, name: 'OneOrder', description: `${data.planName} plan`,
      prefill: { name: user.name, email: user.email, contact: user.mobile || '' },
      // The server re-checks the signature and asks Razorpay before activating anything.
      handler: (r) => verify.mutate({ orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }),
    }).open();
  }, { success: '' });

  return (
    <>
      <PageHeader title="Subscription" subtitle="Plans are paid per period; nothing is charged automatically.">
        <Segmented label="Billing cycle" value={cycle} onChange={setCycle} options={[['monthly', 'Monthly'], ['annual', 'Annual']]} />
      </PageHeader>
      <Load query={query}>
        {({ subscription: s, plans, payments, configured }) => (
          <div className="space-y-4">
            <div className="rounded-2xl bg-ink p-6 text-white">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-400">Current plan</p>
                  <p className="mt-1 flex items-center gap-3 text-2xl font-semibold">{s.plan_name} <Badge status={s.status} /></p>
                  <p className="mt-1 text-sm text-slate-300">{s.status === 'trialing' ? 'Trial ends' : 'Period ends'} {day(s.current_period_end)}{!!s.cancel_at_period_end && ' · will not renew'}{s.pending_plan_id && ` · changes to ${plans.find((p) => p.id === s.pending_plan_id)?.name} at renewal`}</p>
                </div>
                {s.cancel_at_period_end
                  ? <Button variant="secondary" onClick={() => change.mutate({ url: '/billing/resume' })}>Keep my plan</Button>
                  : <Button variant="secondary" onClick={async () => (await confirmAction({ title: 'Cancel subscription?', message: 'You keep access until the current period ends.', confirmLabel: 'Cancel plan', danger: true })) && change.mutate({ url: '/billing/cancel' })}>Cancel plan</Button>}
              </div>
            </div>
            {!configured && <Alert>Online payments are not switched on yet. Contact support to renew or upgrade.</Alert>}
            <div className="grid gap-4 md:grid-cols-3">
              {plans.map((p) => {
                const price = cycle === 'annual' ? p.price_annual : p.price_monthly;
                const lower = Number(p.price_monthly) < Number(s.price_monthly);
                return (
                  <div key={p.id} className={`card p-5 ${p.id === s.plan_id ? 'ring-2 ring-brand-600' : ''}`}>
                    <p className="font-semibold">{p.name}</p>
                    <p className="mt-1 text-2xl font-semibold">{inr(price)}<span className="text-sm font-normal text-slate-500"> / {cycle === 'annual' ? 'year' : 'month'}</span></p>
                    <ul className="mt-3 space-y-1.5 text-sm text-slate-600">{[`${p.max_branches} branch${p.max_branches > 1 ? 'es' : ''}`, `${p.max_staff} staff accounts`].map((line) => <li key={line} className="flex gap-2"><Check className="size-4 text-emerald-600" />{line}</li>)}</ul>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button size="sm" disabled={!configured} loading={pay.isPending && pay.variables === p.id} onClick={() => pay.mutate(p.id)}>
                        {p.id === s.plan_id ? 'Pay / renew' : lower ? 'Buy' : 'Upgrade'}
                      </Button>
                      {lower && <Button size="sm" variant="secondary" onClick={() => change.mutate({ url: '/billing/downgrade', body: { planId: p.id } })}>Downgrade</Button>}
                    </div>
                  </div>
                );
              })}
            </div>
            <Card title="Payment history" pad={false}>
              <Table rows={payments} empty="No payments yet" columns={[
                ['Date', (y) => dateTime(y.created_at)], ['Plan', (y) => `${y.plan_name} (${y.billing_cycle})`], ['Amount', (y) => inr(y.amount)],
                ['Status', (y) => <><Badge status={y.status} />{y.failure_reason && <span className="block text-xs text-red-700">{y.failure_reason}</span>}</>],
                ['Invoice', (y) => (y.status === 'paid'
                  ? <Button size="sm" variant="ghost" onClick={() => download(`/billing/invoices/${y.id}`, `${y.invoice_number}.pdf`).catch((e) => toast(errorMessage(e), 'error'))}><Download className="size-3.5" />{y.invoice_number}</Button>
                  : '—')],
              ]} />
            </Card>
          </div>
        )}
      </Load>
    </>
  );
}

function ProfileForm({ restaurant }) {
  const [v, bind, setV] = useForm({
    name: restaurant.name, address: restaurant.address, city: restaurant.city, state: restaurant.state, pincode: restaurant.pincode,
    gstNumber: restaurant.gst_number || '', fssaiNumber: restaurant.fssai_number || '', logoUrl: restaurant.logo_url || '',
    imageUrl: restaurant.image_url || '', outletCount: restaurant.outlet_count,
  });
  const save = useAction(() => api.put('/restaurant/profile', v), { success: 'Profile saved' });
  const set = (key) => (value) => setV((x) => ({ ...x, [key]: value }));
  return (
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {[['name', 'Restaurant name'], ['address', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code']].map(([k, label]) => <Input key={k} label={label} required {...bind(k)} />)}
        <Input label="Number of outlets" type="number" min="1" required {...bind('outletCount')} />
        <Input label="GST number" {...bind('gstNumber')} />
        <Input label="FSSAI licence number" {...bind('fssaiNumber')} />
        <ImageField label="Restaurant logo" value={v.logoUrl} onChange={set('logoUrl')} />
        <ImageField label="Restaurant image" value={v.imageUrl} onChange={set('imageUrl')} />
        <Button type="submit" className="sm:col-span-2 sm:justify-self-start" loading={save.isPending}>Save profile</Button>
      </form>
  );
}

export function Settings() {
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();
  const owner = can(user, 'restaurant.manage');
  const query = useGet('/restaurant/profile', undefined, { enabled: owner });
  const [v, bind] = useForm({ currentPassword: '', newPassword: '' });
  const change = useAction(() => api.post('/auth/change-password', v), {
    onSuccess: () => { useAuth.getState().clear(); navigate('/login'); },
  });
  return (
    <>
      <PageHeader title="Settings" subtitle="Your restaurant details and account security." />
      <div>
        {owner && (
          <FormSection title="Restaurant profile" description="Shown on receipts and used to verify your business.">
            <Load query={query}>{({ restaurant }) => <ProfileForm restaurant={restaurant} />}</Load>
          </FormSection>
        )}
        <FormSection title="Password" description="Changing it signs you out so you can sign in again.">
          <form className="max-w-sm space-y-4" onSubmit={(e) => { e.preventDefault(); change.mutate(); }}>
            <Input label="Current password" type="password" autoComplete="current-password" required {...bind('currentPassword')} />
            <Input label="New password" type="password" autoComplete="new-password" minLength={10} required {...bind('newPassword')} />
            <Button type="submit" loading={change.isPending}>Change password</Button>
          </form>
        </FormSection>
      </div>
    </>
  );
}

export function Ticket({ base, id, onClose, admin }) {
  const query = useGet(`${base}/${id}`, undefined, { refetchInterval: 15000 });
  const [message, setMessage] = useState('');
  const reply = useAction(() => api.post(`${base}/${id}/reply`, { message }), { onSuccess: () => setMessage('') });
  const close = useAction(() => api.post(`${base}/${id}/status`, { status: 'closed' }), { onSuccess: onClose });
  return (
    <Modal title="Support ticket" onClose={onClose} wide>
      <Load query={query}>
        {({ ticket }) => (
          <div>
            <p className="font-semibold">{ticket.subject} <Badge status={ticket.status} /></p>
            {ticket.contact_email && <p className="text-sm text-slate-500">{ticket.contact_name} · {ticket.contact_email}</p>}
            <ul className="my-4 space-y-2">
              {ticket.messages.map((m) => (
                <li key={m.id} className={`rounded-lg p-3 text-sm ${m.from_support ? 'bg-brand-50' : 'bg-slate-100'}`}>
                  <p className="mb-1 text-xs text-slate-500">{m.from_support ? 'OneOrder support' : m.author || ticket.contact_name} · {dateTime(m.created_at)}</p>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </li>
              ))}
            </ul>
            <form onSubmit={(e) => { e.preventDefault(); reply.mutate(); }}>
              <textarea className="input" rows={3} required aria-label="Reply" placeholder="Write a reply" value={message} onChange={(e) => setMessage(e.target.value)} />
              <div className="mt-2 flex justify-between">
                {admin ? <Button variant="secondary" onClick={() => close.mutate()}>Close ticket</Button> : <span />}
                <Button type="submit" loading={reply.isPending}>Send reply</Button>
              </div>
            </form>
          </div>
        )}
      </Load>
    </Modal>
  );
}

export const TicketTable = ({ tickets, onOpen, admin }) => (
  <Table rows={tickets} empty="No tickets" columns={[
    ['Subject', (t) => <button className="font-medium text-brand-700 hover:underline" onClick={() => onOpen(t.id)}>{t.subject}</button>],
    ...(admin ? [['From', (t) => t.restaurant_name || t.contact_email]] : []),
    ['Status', (t) => <Badge status={t.status} />], ['Updated', (t) => dateTime(t.updated_at)],
  ]} />
);

export function Support() {
  const [open, setOpen] = useState(null);
  const query = useGet('/support/tickets');
  const [v, bind, setV] = useForm({ subject: '', message: '' });
  const create = useAction(() => api.post('/support/tickets', v), { success: 'Ticket created', onSuccess: () => setV({ subject: '', message: '' }) });
  return (
    <>
      <PageHeader title="Support" subtitle="Ask us about setup, connections or billing." />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="New ticket">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <Input label="Subject" required {...bind('subject')} />
            <Field label="How can we help?"><textarea className="input" rows={5} required {...bind('message')} /></Field>
            <Button type="submit" loading={create.isPending}>Send</Button>
          </form>
        </Card>
        <Card title="Your tickets" pad={false} className="lg:col-span-2">
          <Load query={query}>{({ tickets }) => (tickets.length ? <TicketTable tickets={tickets} onOpen={setOpen} /> : <Empty icon={MessageSquare} title="No tickets yet">Replies from our team will appear here.</Empty>)}</Load>
        </Card>
      </div>
      {open && <Ticket base="/support/tickets" id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
