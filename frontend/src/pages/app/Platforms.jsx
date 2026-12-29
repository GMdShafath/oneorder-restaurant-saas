import { useState } from 'react';
import { CheckCircle2, Copy, History, Plug, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { api, API_URL } from '../../lib/api';
import { Alert, Badge, Button, Input, Load, Modal, PageHeader, Select, Stat, Table, useAction, useForm, useGet } from '../../components/ui';
import { confirmAction, toast } from '../../store/ui';
import { dateTime, title, platformOf } from '../../lib/format';

const copy = (text) => navigator.clipboard.writeText(text).then(() => toast('Copied'));
const absolute = (path) => new URL(`${API_URL}${path.replace(/^\/v1/, '')}`, window.location.origin).href;

function ConnectModal({ platform, onClose }) {
  const [values, bind] = useForm({ mode: platform.connection?.mode || 'demo', callbackUrl: '', commissionPercent: platform.connection?.commission_percent || 0 });
  const [result, setResult] = useState(null);
  const connect = useAction(() => api.post(`/integrations/${platform.provider}/connect`, {
    mode: values.mode, commissionPercent: values.commissionPercent, ...(values.mode !== 'demo' && { callbackUrl: values.callbackUrl }),
  }), {
    success: '',
    onSuccess: (data) => {
      if (data.webhookSecret) return setResult(data);
      toast(`${platform.label} connected`);
      return onClose();
    },
  });
  if (result) {
    return (
      <Modal title="Save your webhook details" onClose={onClose} wide>
        <Alert>The signing secret is shown only once. Enter it, with the webhook URL, in the settings of the app or website that will send orders.</Alert>
        {!result.verified && <Alert tone="red" className="mt-3">Your callback URL did not verify: {result.error}. Fix it, then press Reconnect on the platform card.</Alert>}
        {[['Webhook URL (send orders here)', absolute(result.webhookPath)], ['Signing secret', result.webhookSecret]].map(([label, value]) => (
          <div key={label} className="mt-4">
            <p className="text-sm font-medium">{label}</p>
            <div className="mt-1 flex gap-2"><code className="input break-all">{value}</code><Button variant="secondary" aria-label={`Copy ${label}`} onClick={() => copy(value)}><Copy className="size-4" /></Button></div>
          </div>
        ))}
        <div className="mt-5 text-right"><Button onClick={onClose}>I have saved it</Button></div>
      </Modal>
    );
  }
  return (
    <Modal title={`Connect ${platform.label}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); connect.mutate(); }}>
        <Select label="Mode" {...bind('mode')} options={platform.modes.map((m) => [m, m === 'demo' ? 'Demo (simulated orders)' : title(m)])} />
        {platform.partnerNote && <Alert tone="blue">{platform.partnerNote}</Alert>}
        {values.mode !== 'demo' && platform.provider.startsWith('app:') && <Alert tone="blue">{platform.label} (or an integrator working for you) must be able to send orders to a webhook. OneOrder cannot pull orders from an app that does not support this.</Alert>}
        {values.mode !== 'demo' && <Input label="Callback URL" type="url" placeholder="https://example.com/oneorder" required hint="Order status and menu updates are sent here, signed." {...bind('callbackUrl')} />}
        <Input label="Commission % (for estimates)" type="number" min="0" max="60" step="0.01" {...bind('commissionPercent')} />
        <Button type="submit" className="w-full" loading={connect.isPending}>Connect</Button>
      </form>
    </Modal>
  );
}

function Outlets({ connection, branches }) {
  const [values, bind, setValues] = useForm({ branchId: '', externalOutletId: '' });
  const add = useAction(() => api.post(`/integrations/${connection.id}/outlets`, { branchId: values.branchId || branches[0]?.id, externalOutletId: values.externalOutletId }),
    { onSuccess: () => setValues({ branchId: '', externalOutletId: '' }) });
  const remove = useAction((id) => api.delete(`/integrations/${connection.id}/outlets/${id}`));
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-slate-500">Outlet mapping</p>
      {connection.outlets.map((o) => (
        <div key={o.id} className="flex items-center justify-between py-1 text-sm">
          <span>{o.branch_name} → <code>{o.external_outlet_id}</code></span>
          <button aria-label={`Remove mapping for ${o.branch_name}`} className="p-1 text-slate-400 hover:text-red-600" onClick={() => remove.mutate(o.id)}><Trash2 className="size-4" /></button>
        </div>
      ))}
      <form className="mt-1 flex gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Select aria-label="Branch" className="flex-1" {...bind('branchId')} options={branches.map((b) => [b.id, b.name])} />
        <input className="input flex-1" aria-label="Outlet ID" placeholder="Outlet ID" required {...bind('externalOutletId')} />
        <Button type="submit" size="sm" variant="secondary" loading={add.isPending}>Map</Button>
      </form>
    </div>
  );
}

function Logs({ id, onClose }) {
  const query = useGet(`/integrations/${id}/logs`);
  return (
    <Modal title="Recent activity" onClose={onClose} wide>
      <Load query={query}>
        {({ logs }) => <Table rows={logs} empty="No activity yet" columns={[
          ['When', (l) => dateTime(l.created_at)], ['Action', (l) => `${l.direction === 'inbound' ? '← ' : '→ '}${l.action}`],
          ['Result', (l) => <Badge tone={l.success ? 'green' : 'red'}>{l.success ? 'OK' : 'Failed'}</Badge>], ['Detail', (l) => l.message || '—'],
        ]} />}
      </Load>
    </Modal>
  );
}

function AddAppModal({ platforms, onPick, onClose }) {
  const [v, bind] = useForm({ name: '' });
  const submit = (e) => {
    e.preventDefault();
    const name = v.name.trim();
    const existing = platforms.find((p) => p.label.toLowerCase() === name.toLowerCase());
    onPick(existing || { provider: `app:${name}`, label: name, modes: ['demo', 'sandbox', 'live'], partnerNote: null, connection: null, enabled: true });
  };
  return (
    <Modal title="Connect an app" onClose={onClose}>
      <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {platforms.map((p) => {
          const connected = p.connection && p.connection.status !== 'disconnected';
          return (
            <li key={p.provider} className="flex items-center gap-3 px-3 py-2.5">
              <span aria-hidden="true" className={`flex size-8 items-center justify-center rounded-lg text-sm font-bold text-white ${platformOf(p.provider).color}`}>{p.label[0].toUpperCase()}</span>
              <span className="flex-1 text-sm font-medium">{p.label}</span>
              {connected
                ? <Badge status={p.connection.status} />
                : <Button size="sm" disabled={!p.enabled} onClick={() => onPick(p)}>Connect</Button>}
            </li>
          );
        })}
      </ul>
      <form className="mt-5" onSubmit={submit}>
        <p className="text-sm font-semibold">Another delivery app</p>
        <p className="mt-0.5 text-xs text-slate-500">Type its name, then choose demo or a webhook connection.</p>
        <div className="mt-2 flex gap-2">
          <input className="input" aria-label="App name" placeholder="App name" required minLength={2} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9 &.'+\-]+" title="Letters, numbers, spaces and & . ' + -" {...bind('name')} />
          <Button type="submit"><Plus className="size-4" />Connect</Button>
        </div>
      </form>
    </Modal>
  );
}

function PlatformCard({ platform, branches, onConnect, onLogs }) {
  const c = platform.connection;
  const active = c && c.status !== 'disconnected';
  const verify = useAction(() => api.post(`/integrations/${c.id}/verify`));
  const disconnect = useAction(() => api.post(`/integrations/${c.id}/disconnect`));
  const demo = useAction(() => api.post(`/integrations/${c.id}/demo-order`, {}), { success: 'Demo order created' });
  const sync = useAction(() => api.post(`/menu/sync/${c.id}`), { success: 'Menu synchronised' });
  return (
    <div className={`card flex flex-col gap-4 overflow-hidden p-5 ${c?.status === 'connected' ? '!shadow-[0_0_0_1px_rgb(16_185_129/.45),0_1px_2px_rgb(16_24_40/.05)]' : ''}`}>
      <div className="flex items-center gap-3">
        <span className={`flex size-11 items-center justify-center rounded-xl text-lg font-bold text-white ${platformOf(platform.provider).color}`} aria-hidden="true">{platform.label[0]}</span>
        <div className="flex-1"><p className="font-semibold">{platform.label}</p><p className="text-xs text-slate-500">{c ? `${title(c.mode)} mode` : 'Not set up'}</p></div>
        <Badge status={c?.status || 'disconnected'} />
      </div>
      {!platform.enabled && <Alert>Disabled by OneOrder for now.</Alert>}
      {c && (
        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
          <div><dt className="text-xs text-slate-500">Last synchronisation</dt><dd className="font-medium">{dateTime(c.last_sync_at)}</dd></div>
          <div><dt className="text-xs text-slate-500">Last API request</dt><dd className="font-medium">{dateTime(c.last_request_at)}</dd></div>
        </dl>
      )}
      {c?.last_error && <Alert tone="red">{c.last_error}</Alert>}
      {platform.partnerNote && <p className="text-xs text-slate-500">{platform.partnerNote}</p>}
      {(platform.provider === 'website' || platform.provider.startsWith('app:')) && active && c.mode !== 'demo' && <p className="text-xs break-all text-slate-500">Webhook: {absolute(`/webhooks/website/${c.public_key}`)}</p>}
      {active && <Outlets connection={c} branches={branches} />}
      <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        {!active && <Button size="sm" disabled={!platform.enabled} onClick={onConnect}>{c ? 'Reconnect' : 'Connect'}</Button>}
        {active && (
          <>
            {c.mode === 'demo' && <Button size="sm" loading={demo.isPending} onClick={() => demo.mutate()}>Create demo order</Button>}
            <Button size="sm" variant="secondary" loading={sync.isPending} onClick={() => sync.mutate()}><RefreshCw className="size-3.5" />Sync menu</Button>
            <Button size="sm" variant="secondary" loading={verify.isPending} onClick={() => verify.mutate()}>Verify</Button>
            <Button size="sm" variant="secondary" onClick={onConnect}>Reconnect</Button>
            <Button size="sm" variant="danger" onClick={async () => (await confirmAction({ title: `Disconnect ${platform.label}?`, message: 'Orders from this platform will stop until you reconnect.', danger: true, confirmLabel: 'Disconnect' })) && disconnect.mutate()}>Disconnect</Button>
          </>
        )}
        {c && <Button size="sm" variant="ghost" onClick={onLogs}><History className="size-3.5" />Activity</Button>}
      </div>
    </div>
  );
}

export default function Platforms() {
  const query = useGet('/integrations', undefined, { refetchInterval: 20000 });
  const branches = useGet('/restaurant/branches');
  const [connecting, setConnecting] = useState(null);
  const [logs, setLogs] = useState(null);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader title="Connected Platforms" subtitle="Only official APIs and authorised partners are used.">
        <Button size="lg" onClick={() => setAdding(true)} disabled={!query.data}><Plus className="size-4" />Connect an app</Button>
      </PageHeader>
      <Load query={query}>
        {({ platforms }) => (
          <>
            <div className="mb-5 grid gap-4 sm:grid-cols-3">
              <Stat label="Connected" value={platforms.filter((p) => p.connection?.status === 'connected').length} icon={CheckCircle2} tone="green" note={`of ${platforms.length} channels`} />
              <Stat label="Needing attention" value={platforms.filter((p) => p.connection?.status === 'error').length} icon={Plug} tone="amber" />
              <Stat label="In demo mode" value={platforms.filter((p) => p.connection?.mode === 'demo' && p.connection.status !== 'disconnected').length} icon={ShieldCheck} tone="blue" note="Simulated orders only" />
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              {platforms.map((p) => <PlatformCard key={p.provider} platform={p} branches={branches.data?.branches || []} onConnect={() => setConnecting(p)} onLogs={() => setLogs(p.connection.id)} />)}
              <button type="button" onClick={() => setAdding(true)} className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center transition hover:border-brand-500 hover:bg-brand-50">
                <span className="rounded-xl bg-brand-600 p-3 text-white"><Plus className="size-5" /></span>
                <span className="font-semibold">Connect another app</span>
                <span className="max-w-xs text-sm text-slate-500">Add any other delivery app by name.</span>
              </button>
            </div>
          </>
        )}
      </Load>
      {adding && <AddAppModal platforms={query.data.platforms} onPick={(p) => { setAdding(false); setConnecting(p); }} onClose={() => setAdding(false)} />}
      {connecting && <ConnectModal platform={connecting} onClose={() => setConnecting(null)} />}
      {logs && <Logs id={logs} onClose={() => setLogs(null)} />}
    </>
  );
}
