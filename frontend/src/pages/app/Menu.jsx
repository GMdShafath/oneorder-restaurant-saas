import { useState } from 'react';
import { Link2, Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { useAuth, can } from '../../store/auth';
import { Badge, Button, Card, Empty, Field, Input, Load, Modal, PageHeader, IconButton, SearchInput, Segmented, Select, Stat, Switch, useAction, useForm, useGet } from '../../components/ui';
import { confirmAction, toast } from '../../store/ui';
import { inr, platformOf } from '../../lib/format';

export function ImageField({ label, value, onChange }) {
  const [busy, setBusy] = useState(false);
  const upload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('image', file);
      onChange((await api.post('/restaurant/uploads', form)).data.url);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Field label={label} hint={busy ? 'Uploading…' : 'Upload a JPG, PNG or WebP (max 3 MB), or paste an image link.'}>
      {value && <img src={value} alt="" className="mb-2 h-16 rounded-lg object-cover" />}
      <input className="input mb-2" type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy} />
      <input className="input" type="url" placeholder="https://…" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label={`${label} link`} />
    </Field>
  );
}

/** Editable list of small rows (variants, add-ons, recipe). */
function Rows({ label, rows, onChange, columns, blank }) {
  const set = (i, key, value) => onChange(rows.map((r, n) => (n === i ? { ...r, [key]: value } : r)));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-medium">{label}</span>
        <Button size="sm" variant="ghost" onClick={() => onChange([...rows, { ...blank }])}><Plus className="size-3.5" />Add</Button>
      </div>
      {rows.map((row, i) => (
        <div key={i} className="mb-2 flex gap-2">
          {columns.map(([key, placeholder, props]) => (props.options
            ? <Select key={key} aria-label={placeholder} className="flex-1" value={row[key]} onChange={(e) => set(i, key, e.target.value)} options={props.options} />
            : <input key={key} className="input flex-1" aria-label={placeholder} placeholder={placeholder} required value={row[key]} onChange={(e) => set(i, key, e.target.value)} {...props} />))}
          <Button size="sm" variant="ghost" aria-label="Remove row" onClick={() => onChange(rows.filter((_, n) => n !== i))}><Trash2 className="size-4" /></Button>
        </div>
      ))}
    </div>
  );
}

function ItemModal({ item, categories, stock, onClose }) {
  const [v, bind, setV] = useForm({
    categoryId: item.category_id || item.categoryId, name: item.name || '', description: item.description || '', price: item.price ?? '',
    imageUrl: item.image_url || '', isVeg: item.id ? !!item.is_veg : true, isAvailable: item.id ? !!item.is_available : true,
    variants: (item.variants || []).map((x) => ({ name: x.name, price: x.price })),
    customizations: (item.customizations || []).map((x) => ({ name: x.name, extraPrice: x.extra_price })),
    ingredients: (item.ingredients || []).map((x) => ({ inventoryId: x.inventory_id, quantity: x.quantity })),
  });
  const save = useAction(() => {
    const body = { ...v, isVeg: v.isVeg === true || v.isVeg === 'true' };
    return item.id ? api.put(`/menu/items/${item.id}`, body) : api.post('/menu/items', body);
  }, { success: 'Item saved', onSuccess: onClose });
  const set = (key) => (value) => setV((x) => ({ ...x, [key]: value }));
  return (
    <Modal title={item.id ? 'Edit item' : 'Add item'} onClose={onClose} wide>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" required {...bind('name')} />
          <Input label="Price (₹)" type="number" min="0" step="0.01" required {...bind('price')} />
          <Select label="Category" {...bind('categoryId')} options={categories.map((c) => [c.id, c.name])} />
          <Select label="Type" value={String(v.isVeg)} onChange={(e) => set('isVeg')(e.target.value === 'true')} options={[['true', 'Vegetarian'], ['false', 'Non-vegetarian']]} />
        </div>
        <Field label="Description"><textarea className="input" rows={2} maxLength={500} {...bind('description')} /></Field>
        <ImageField label="Photo" value={v.imageUrl} onChange={set('imageUrl')} />
        <Rows label="Variants" rows={v.variants} onChange={set('variants')} blank={{ name: '', price: '' }} columns={[['name', 'Variant (e.g. Large)', {}], ['price', 'Price', { type: 'number', min: 0, step: '0.01' }]]} />
        <Rows label="Customisations" rows={v.customizations} onChange={set('customizations')} blank={{ name: '', extraPrice: 0 }} columns={[['name', 'Add-on (e.g. Extra cheese)', {}], ['extraPrice', 'Extra price', { type: 'number', min: 0, step: '0.01' }]]} />
        {stock.length > 0
          ? <Rows label="Ingredients used per serving" rows={v.ingredients} onChange={set('ingredients')} blank={{ inventoryId: stock[0].id, quantity: '' }}
              columns={[['inventoryId', 'Ingredient', { options: stock.map((s) => [s.id, `${s.name} (${s.unit})`]) }], ['quantity', 'Quantity', { type: 'number', min: '0.001', step: '0.001' }]]} />
          : <p className="text-xs text-slate-500">Add ingredients on the Inventory page to deduct stock automatically.</p>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.isAvailable} onChange={(e) => set('isAvailable')(e.target.checked)} />Available to order</label>
        <Button type="submit" className="w-full" loading={save.isPending}>Save item</Button>
      </form>
    </Modal>
  );
}

function Mappings({ item, connections, onClose }) {
  const [values, bind] = useForm(Object.fromEntries(item.mappings.map((m) => [m.integration_id, m.external_item_id])));
  const save = useAction((id) => api.put(`/menu/items/${item.id}/mappings/${id}`, { externalItemId: values[id] }), { success: 'Mapping saved' });
  return (
    <Modal title={`Platform IDs · ${item.name}`} onClose={onClose}>
      {!connections.length && <Empty title="No connected platforms" />}
      {connections.map((c) => {
        const mapping = item.mappings.find((m) => m.integration_id === c.id);
        return (
          <form key={c.id} className="mb-4" onSubmit={(e) => { e.preventDefault(); save.mutate(c.id); }}>
            <div className="mb-1 flex items-center justify-between text-sm font-medium">{platformOf(c.provider).label}{mapping && <Badge status={mapping.sync_status} />}</div>
            <div className="flex gap-2"><input className="input" required placeholder={`Default: ${item.id}`} aria-label={`${platformOf(c.provider).label} item ID`} {...bind(c.id)} /><Button type="submit" size="sm" variant="secondary">Save</Button></div>
            {mapping?.sync_error && <p className="mt-1 text-xs text-red-700">{mapping.sync_error}</p>}
          </form>
        );
      })}
    </Modal>
  );
}

const VegMark = ({ veg }) => (
  <span title={veg ? 'Vegetarian' : 'Non-vegetarian'} className={`flex size-4 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] ${veg ? 'border-green-700' : 'border-red-700'}`}>
    <span className={`size-2 rounded-full ${veg ? 'bg-green-700' : 'bg-red-700'}`} />
    <span className="sr-only">{veg ? 'Vegetarian' : 'Non-vegetarian'}</span>
  </span>
);

function ItemCard({ item: i, canToggle, manage, onToggle, onEdit, onMap, onDelete }) {
  return (
    <article className="card flex flex-col overflow-hidden transition hover:shadow-raised">
      <div className="flex gap-3 p-4">
        {i.image_url
          ? <img src={i.image_url} alt="" className={`size-20 shrink-0 rounded-lg object-cover ${i.is_available ? '' : 'grayscale'}`} />
          : <div className="flex size-20 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400"><UtensilsCrossed className="size-6" /></div>}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2"><VegMark veg={i.is_veg} /><h3 className="text-sm leading-tight font-semibold">{i.name}</h3></div>
          <p className="mt-1 text-base font-semibold tabular-nums">{inr(i.price)}</p>
          {i.description && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{i.description}</p>}
          <p className="mt-1 text-xs text-slate-500">{[i.variants.length && `${i.variants.length} variants`, i.customizations.length && `${i.customizations.length} add-ons`].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      {i.mappings.length > 0 && <p className="flex flex-wrap gap-1 px-4 pb-3">{i.mappings.map((m) => <Badge key={m.id} status={m.sync_status}>{platformOf(m.provider).label}: {m.sync_status}</Badge>)}</p>}
      <div className="mt-auto flex items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2">
        {canToggle && <Switch label={`${i.name} available`} checked={!!i.is_available} onChange={onToggle} />}
        <span className={`text-xs font-medium ${i.is_available ? 'text-emerald-700' : 'text-red-700'}`}>{i.is_available ? 'In stock' : 'Out of stock'}</span>
        {manage && (
          <div className="ml-auto flex">
            <IconButton label={`Platform IDs for ${i.name}`} icon={Link2} onClick={onMap} />
            <IconButton label={`Edit ${i.name}`} icon={Pencil} onClick={onEdit} />
            <IconButton label={`Delete ${i.name}`} icon={Trash2} className="hover:!text-red-600" onClick={onDelete} />
          </div>
        )}
      </div>
    </article>
  );
}

export default function Menu() {
  const user = useAuth((s) => s.user);
  const manage = can(user, 'menu.manage');
  const [branchId, setBranchId] = useState('');
  const [editing, setEditing] = useState(null);
  const [mapping, setMapping] = useState(null);
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('all');
  const branches = useGet('/restaurant/branches');
  const query = useGet('/menu', branchId ? { branchId } : {});
  const stock = useGet('/inventory', branchId ? { branchId } : {}, { enabled: manage });
  const platforms = useGet('/integrations', undefined, { enabled: can(user, 'integrations.manage') });
  const connections = (platforms.data?.platforms || []).filter((p) => p.connection?.status === 'connected').map((p) => ({ ...p.connection, provider: p.provider }));

  const addCategory = useAction(() => api.post('/menu/categories', { branchId: query.data.branchId, name: category }), { success: 'Category added', onSuccess: () => setCategory('') });
  const removeCategory = useAction((id) => api.delete(`/menu/categories/${id}`), { onSuccess: () => setSelected(null) });
  const removeItem = useAction((id) => api.delete(`/menu/items/${id}`));
  const availability = useAction(({ id, available }) => api.patch(`/menu/items/${id}/availability`, { available }));
  const ask = async (name, run) => (await confirmAction({ title: `Delete ${name}?`, message: 'This cannot be undone.', danger: true, confirmLabel: 'Delete' })) && run();

  const matches = (i) => i.name.toLowerCase().includes(search.trim().toLowerCase())
    && (show === 'all' || (show === 'veg' && i.is_veg) || (show === 'nonveg' && !i.is_veg) || (show === 'out' && !i.is_available));

  return (
    <>
      <PageHeader title="Menu" subtitle="Each branch has its own menu.">
        {(branches.data?.branches.length > 1) && <Select aria-label="Branch" value={branchId || query.data?.branchId || ''} onChange={(e) => { setBranchId(e.target.value); setSelected(null); }} options={branches.data.branches.map((b) => [b.id, b.name])} />}
      </PageHeader>
      <Load query={query} rows={6}>
        {({ categories }) => {
          const items = categories.flatMap((c) => c.items);
          const out = items.filter((i) => !i.is_available).length;
          const visible = categories.filter((c) => !selected || c.id === selected)
            .map((c) => ({ ...c, shown: c.items.filter(matches) }))
            .filter((c) => c.shown.length || (!search && show === 'all'));
          return (
            <>
              <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat label="Items" value={items.length} />
                <Stat label="In stock" value={items.length - out} />
                <Stat label="Out of stock" value={out} />
                <Stat label="Categories" value={categories.length} />
              </div>
              <div className="grid items-start gap-5 lg:grid-cols-[15rem_1fr]">
                <aside className="card p-3 lg:sticky lg:top-20">
                  <p className="px-2 pb-2 text-xs font-semibold text-slate-500">Categories</p>
                  <ul className="space-y-0.5">
                    {[{ id: null, name: 'All items', items }, ...categories].map((c) => (
                      <li key={c.id ?? 'all'}>
                        <button onClick={() => setSelected(c.id)} aria-pressed={selected === c.id} className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium ${selected === c.id ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                          <span className="truncate">{c.name}</span><span className="text-xs text-slate-400 tabular-nums">{c.items.length}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {manage && (
                    <form className="mt-3 flex gap-2 border-t border-slate-100 pt-3" onSubmit={(e) => { e.preventDefault(); addCategory.mutate(); }}>
                      <input className="input min-w-0" placeholder="New category" aria-label="New category" required value={category} onChange={(e) => setCategory(e.target.value)} />
                      <Button type="submit" variant="secondary" loading={addCategory.isPending} aria-label="Add category"><Plus className="size-4" /></Button>
                    </form>
                  )}
                </aside>

                <div className="min-w-0 space-y-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <SearchInput className="min-w-48 flex-1" placeholder="Search dishes" aria-label="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} />
                    <Segmented label="Show" value={show} onChange={setShow} options={[['all', 'All'], ['veg', 'Veg'], ['nonveg', 'Non-veg'], ['out', 'Out of stock', out]]} />
                  </div>
                  {!categories.length && <div className="card"><Empty icon={UtensilsCrossed} title="Your menu is empty">Add a category, then add dishes to it.</Empty></div>}
                  {categories.length > 0 && !visible.length && <div className="card"><Empty title="No dishes match">Try a different search or filter.</Empty></div>}
                  {visible.map((c) => (
                    <section key={c.id}>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h2 className="font-semibold">{c.name} <span className="text-sm font-normal text-slate-400">{c.shown.length}</span></h2>
                        {manage && (
                          <div className="flex items-center gap-1">
                            <Button size="sm" variant="secondary" onClick={() => setEditing({ categoryId: c.id })}><Plus className="size-3.5" />Add item</Button>
                            <IconButton label={`Delete category ${c.name}`} icon={Trash2} onClick={() => ask(`${c.name} and its items`, () => removeCategory.mutate(c.id))} />
                          </div>
                        )}
                      </div>
                      {!c.shown.length && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No items yet.</p>}
                      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                        {c.shown.map((i) => (
                          <ItemCard key={i.id} item={i} manage={manage} canToggle={can(user, 'menu.availability')}
                            onToggle={(available) => availability.mutate({ id: i.id, available })} onEdit={() => setEditing(i)} onMap={() => setMapping(i)} onDelete={() => ask(i.name, () => removeItem.mutate(i.id))} />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            </>
          );
        }}
      </Load>
      {editing && <ItemModal item={editing} categories={query.data.categories} stock={stock.data?.items || []} onClose={() => setEditing(null)} />}
      {mapping && <Mappings item={mapping} connections={connections} onClose={() => setMapping(null)} />}
    </>
  );
}
