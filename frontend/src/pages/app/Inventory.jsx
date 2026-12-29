import { useState } from 'react';
import { AlertTriangle, Boxes, CheckCircle2, History as HistoryIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth, can } from '../../store/auth';
import { Alert, Badge, Button, Card, Input, Load, Modal, PageHeader, IconButton, SearchInput, Segmented, Select, Stat, Table, useAction, useForm, useGet } from '../../components/ui';
import { confirmAction } from '../../store/ui';
import { dateTime, title } from '../../lib/format';

function ItemForm({ item, branches, onClose }) {
  const [v, bind] = useForm({ branchId: branches[0]?.id, name: item.name || '', unit: item.unit || 'kg', quantity: 0, minQuantity: item.min_quantity ?? 0 });
  const save = useAction(() => (item.id ? api.put(`/inventory/${item.id}`, v) : api.post('/inventory', v)), { success: 'Ingredient saved', onSuccess: onClose });
  return (
    <Modal title={item.id ? 'Edit ingredient' : 'Add ingredient'} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {!item.id && <Select label="Branch" {...bind('branchId')} options={branches.map((b) => [b.id, b.name])} />}
        <Input label="Name" required {...bind('name')} />
        <Input label="Unit" required placeholder="kg, litre, pieces" {...bind('unit')} />
        {!item.id && <Input label="Opening quantity" type="number" min="0" step="0.001" required {...bind('quantity')} />}
        <Input label="Alert when at or below" type="number" min="0" step="0.001" required {...bind('minQuantity')} />
        <Button type="submit" className="w-full" loading={save.isPending}>Save</Button>
      </form>
    </Modal>
  );
}

function Adjust({ item, onClose }) {
  const [v, bind] = useForm({ reason: 'purchase', amount: '', note: '' });
  const save = useAction(() => {
    const amount = Number(v.amount);
    const change = v.reason === 'waste' ? -Math.abs(amount) : v.reason === 'purchase' ? Math.abs(amount) : amount;
    return api.post(`/inventory/${item.id}/adjust`, { change, reason: v.reason, note: v.note });
  }, { success: 'Stock updated', onSuccess: onClose });
  return (
    <Modal title={`Update stock · ${item.name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <p className="text-sm text-slate-500">Current: {item.quantity} {item.unit}</p>
        <Select label="Reason" {...bind('reason')} options={[['purchase', 'Purchase (adds)'], ['waste', 'Waste (removes)'], ['adjustment', 'Correction (+ or −)']]} />
        <Input label={`Quantity (${item.unit})`} type="number" step="0.001" required {...bind('amount')} />
        <Input label="Note" {...bind('note')} />
        <Button type="submit" className="w-full" loading={save.isPending}>Save</Button>
      </form>
    </Modal>
  );
}

function History({ item, onClose }) {
  const query = useGet(`/inventory/${item.id}/history`);
  return (
    <Modal title={`History · ${item.name}`} onClose={onClose} wide>
      <Load query={query}>
        {({ history }) => <Table rows={history} empty="No movements yet" columns={[
          ['When', (h) => dateTime(h.created_at)], ['Change', (h) => (h.change_qty > 0 ? `+${h.change_qty}` : h.change_qty)], ['Balance', (h) => h.balance_after],
          ['Reason', (h) => `${title(h.reason)}${h.order_number ? ` ${h.order_number}` : ''}`], ['By', (h) => h.user_name || 'System'], ['Note', (h) => h.note || '—'],
        ]} />}
      </Load>
    </Modal>
  );
}

/** Bar fills at three times the alert level, so a full bar means comfortably stocked. */
function Level({ item }) {
  const full = Number(item.min_quantity) * 3;
  const percent = full ? Math.min(100, (Number(item.quantity) / full) * 100) : 100;
  return (
    <div className="w-40">
      <p className="font-semibold tabular-nums">{item.quantity} <span className="font-normal text-slate-500">{item.unit}</span></p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${item.low ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

export default function Inventory() {
  const user = useAuth((s) => s.user);
  const manage = can(user, 'inventory.manage');
  const [modal, setModal] = useState(null);
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('all');
  const query = useGet('/inventory');
  const branches = useGet('/restaurant/branches');
  const remove = useAction((id) => api.delete(`/inventory/${id}`));
  const close = () => setModal(null);
  const all = query.data?.items || [];
  const low = all.filter((i) => i.low);
  return (
    <>
      <PageHeader title="Inventory" subtitle="Stock is deducted when an order with a recipe is accepted.">
        {manage && <Button onClick={() => setModal({ type: 'form', item: {} })}><Plus className="size-4" />Add ingredient</Button>}
      </PageHeader>
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label="Ingredients tracked" value={all.length} icon={Boxes} tone="blue" />
        <Stat label="Well stocked" value={all.length - low.length} icon={CheckCircle2} tone="green" />
        <Stat label="Low stock" value={low.length} icon={AlertTriangle} tone="amber" note={low.length ? 'At or below the alert level' : 'Nothing needs reordering'} />
      </div>
      {low.length > 0 && <Alert className="mb-4">Low stock: {low.map((i) => `${i.name} (${i.branch_name})`).join(', ')}</Alert>}
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SearchInput className="min-w-48 flex-1" placeholder="Search ingredients" aria-label="Search ingredients" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Segmented label="Show" value={show} onChange={setShow} options={[['all', 'All'], ['low', 'Low stock', low.length]]} />
        </div>
        <Load query={query}>
          {({ items }) => <Table rows={items.filter((i) => (show === 'all' || i.low) && i.name.toLowerCase().includes(search.trim().toLowerCase()))} empty={items.length ? 'No ingredients match' : 'No ingredients yet'} columns={[
            ['Ingredient', (i) => <span className="font-medium">{i.name}<span className="block text-xs font-normal text-slate-500">{i.branch_name}</span></span>],
            ['In stock', (i) => <Level item={i} />], ['Alert at', (i) => `${i.min_quantity} ${i.unit}`, 'tabular-nums text-slate-600'],
            ['Status', (i) => <Badge tone={i.low ? 'amber' : 'green'}>{i.low ? 'Low' : 'OK'}</Badge>],
            ['Actions', (i) => (
              <div className="flex items-center gap-1">
                {manage && <Button size="sm" variant="secondary" onClick={() => setModal({ type: 'adjust', item: i })}>Update stock</Button>}
                <IconButton label={`History of ${i.name}`} icon={HistoryIcon} onClick={() => setModal({ type: 'history', item: i })} />
                {manage && <IconButton label={`Edit ${i.name}`} icon={Pencil} onClick={() => setModal({ type: 'form', item: i })} />}
                {manage && <IconButton label={`Delete ${i.name}`} icon={Trash2} className="hover:!text-red-600" onClick={async () => (await confirmAction({ title: `Delete ${i.name}?`, message: 'Its stock history and recipe links are removed.', danger: true, confirmLabel: 'Delete' })) && remove.mutate(i.id)} />}
              </div>
            )],
          ]} />}
        </Load>
      </Card>
      {modal?.type === 'form' && <ItemForm item={modal.item} branches={branches.data?.branches || []} onClose={close} />}
      {modal?.type === 'adjust' && <Adjust item={modal.item} onClose={close} />}
      {modal?.type === 'history' && <History item={modal.item} onClose={close} />}
    </>
  );
}
