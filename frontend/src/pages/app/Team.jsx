import { useState } from 'react';
import { MapPin, Pencil, Phone, Plus, Store, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { Avatar, Badge, Button, Card, IconButton, Input, Load, Modal, PageHeader, Select, Table, useAction, useForm, useGet } from '../../components/ui';
import { confirmAction } from '../../store/ui';
import { dateTime, title } from '../../lib/format';

function StaffForm({ member, branches, onClose }) {
  const [v, bind] = useForm({ name: member.name || '', email: '', password: '', role: member.role || 'manager', branchId: member.branch_id || branches[0]?.id, status: member.status || 'active' });
  const save = useAction(() => (member.id ? api.put(`/restaurant/staff/${member.id}`, v) : api.post('/restaurant/staff', v)), { success: 'Staff saved', onSuccess: onClose });
  return (
    <Modal title={member.id ? 'Edit staff member' : 'Add staff member'} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Input label="Name" required {...bind('name')} />
        {!member.id && <Input label="Email" type="email" required {...bind('email')} />}
        {!member.id && <Input label="Temporary password" type="password" minLength={10} autoComplete="new-password" required hint="Share it privately and ask them to change it in Settings." {...bind('password')} />}
        <Select label="Role" {...bind('role')} options={[['manager', 'Manager'], ['kitchen', 'Kitchen staff']]} />
        <Select label="Branch" {...bind('branchId')} options={branches.map((b) => [b.id, b.name])} />
        {member.id && <Select label="Status" {...bind('status')} options={[['active', 'Active'], ['disabled', 'Disabled']]} />}
        <Button type="submit" className="w-full" loading={save.isPending}>Save</Button>
      </form>
    </Modal>
  );
}

export function Staff() {
  const [editing, setEditing] = useState(null);
  const query = useGet('/restaurant/staff');
  const branches = useGet('/restaurant/branches');
  const remove = useAction((id) => api.delete(`/restaurant/staff/${id}`));
  return (
    <>
      <PageHeader title="Staff" subtitle="Managers run orders and availability. Kitchen staff see only the kitchen."><Button onClick={() => setEditing({})}><Plus className="size-4" />Add staff</Button></PageHeader>
      <Card pad={false}>
        <Load query={query}>
          {({ staff }) => <Table rows={staff} empty="No staff yet" columns={[
            ['Name', (s) => <span className="flex items-center gap-3"><Avatar name={s.name} /><span className="font-medium">{s.name}<span className="block text-xs font-normal text-slate-500">{s.email}</span></span></span>],
            ['Role', (s) => title(s.role)], ['Branch', (s) => s.branch_name || '—'], ['Status', (s) => <Badge status={s.status} />], ['Last login', (s) => dateTime(s.last_login_at)],
            ['Actions', (s) => (
              <div className="flex gap-1">
                <IconButton label={`Edit ${s.name}`} icon={Pencil} onClick={() => setEditing(s)} />
                <IconButton label={`Remove ${s.name}`} icon={Trash2} className="hover:!text-red-600" onClick={async () => (await confirmAction({ title: `Remove ${s.name}?`, message: 'Their account is deleted and they are signed out.', danger: true, confirmLabel: 'Remove' })) && remove.mutate(s.id)} />
              </div>
            )],
          ]} />}
        </Load>
      </Card>
      {editing && <StaffForm member={editing} branches={branches.data?.branches || []} onClose={() => setEditing(null)} />}
    </>
  );
}

function BranchForm({ branch, onClose }) {
  const [v, bind, setV] = useForm({
    name: branch.name || '', address: branch.address || '', city: branch.city || '', state: branch.state || '', pincode: branch.pincode || '',
    phone: branch.phone || '', isActive: branch.id ? !!branch.is_active : true,
  });
  const save = useAction(() => (branch.id ? api.put(`/restaurant/branches/${branch.id}`, v) : api.post('/restaurant/branches', v)), { success: 'Branch saved', onSuccess: onClose });
  return (
    <Modal title={branch.id ? 'Edit branch' : 'Add branch'} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {[['name', 'Branch name'], ['address', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code']].map(([k, label]) => <Input key={k} label={label} required {...bind(k)} />)}
        <Input label="Phone" {...bind('phone')} />
        {branch.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />Branch is active</label>}
        <Button type="submit" className="w-full" loading={save.isPending}>Save</Button>
      </form>
    </Modal>
  );
}

export function Branches() {
  const [editing, setEditing] = useState(null);
  const query = useGet('/restaurant/branches');
  return (
    <>
      <PageHeader title="Branches" subtitle="Each branch has its own menu, stock, staff and outlet IDs."><Button onClick={() => setEditing({})}><Plus className="size-4" />Add branch</Button></PageHeader>
      <Load query={query}>
        {({ branches }) => (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {branches.map((b) => (
              <div key={b.id} className="card flex flex-col p-5 transition hover:shadow-raised">
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-lg bg-brand-50 p-2.5 text-brand-700"><Store className="size-5" /></span>
                  <Badge status={b.is_active ? 'active' : 'disabled'} />
                </div>
                <p className="mt-3 font-semibold">{b.name}</p>
                <p className="mt-2 flex gap-2 text-sm text-slate-600"><MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />{b.address}, {b.city}, {b.state} {b.pincode}</p>
                {b.phone && <p className="mt-1 flex gap-2 text-sm text-slate-600"><Phone className="mt-0.5 size-4 shrink-0 text-slate-400" />{b.phone}</p>}
                <div className="mt-4 border-t border-slate-100 pt-3"><Button size="sm" variant="secondary" onClick={() => setEditing(b)}><Pencil className="size-3.5" />Edit branch</Button></div>
              </div>
            ))}
          </div>
        )}
      </Load>
      {editing && <BranchForm branch={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
