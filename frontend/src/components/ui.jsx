import { useEffect, useId, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Inbox, Loader2, Search, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../lib/api';
import { useUI, toast } from '../store/ui';
import { platformOf, title } from '../lib/format';

const cx = (...c) => c.filter(Boolean).join(' ');

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, type = 'button', ...props }) {
  const variants = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-[inset_0_1px_0_rgb(255_255_255/.14),0_1px_2px_rgb(16_24_40/.2)]',
    secondary: 'bg-white text-slate-700 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:ring-slate-300 shadow-xs',
    danger: 'bg-white text-red-700 ring-1 ring-red-200 ring-inset hover:bg-red-50',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-[inset_0_1px_0_rgb(255_255_255/.14),0_1px_2px_rgb(16_24_40/.2)]',
    ghost: 'text-slate-600 hover:bg-slate-100 hover:text-ink',
  };
  const sizes = { sm: 'h-8 px-2.5 text-xs', md: 'h-9 px-3.5 text-sm', lg: 'h-11 px-5 text-sm' };
  return (
    <button type={type} disabled={disabled || loading} className={cx('inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition active:scale-[.98] disabled:opacity-50', variants[variant], sizes[size], className)} {...props}>
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export const Card = ({ title: heading, subtitle, actions, className, children, pad = true }) => (
  <section className={cx('card overflow-hidden', className)}>
    {(heading || actions) && (
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold">{heading}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </header>
    )}
    <div className={pad ? 'p-5' : ''}>{children}</div>
  </section>
);

const SECTIONS = { '': 'Operate', orders: 'Operate', kitchen: 'Operate', analytics: 'Business', subscription: 'Business', settings: 'Business', support: 'Business' };

export function PageHeader({ title: heading, subtitle, children }) {
  const [, area, page = ''] = useLocation().pathname.split('/');
  return (
    <div className="hero mb-6 flex flex-wrap items-end justify-between gap-5 rounded-3xl px-6 py-8 sm:px-10 sm:py-10">
      <div>
        <p className="pill">{area === 'admin' ? 'Platform admin' : SECTIONS[page] || 'Manage'}</p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h1>
        {subtitle && <p className="mt-2 max-w-xl text-slate-300">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export const Stat = ({ label, value, note, icon: Icon, tone = 'gray' }) => (
  <div className="card p-4 sm:p-5">
    <div className="flex items-start justify-between gap-2">
      <p className="text-[13px] font-medium text-slate-500">{label}</p>
      {Icon && <span className={cx('rounded-lg p-1.5', TONES[tone])}><Icon className="size-4" /></span>}
    </div>
    <p className="mt-2 text-3xl font-semibold tracking-tight">{value}</p>
    {note && <div className="mt-1 text-xs text-slate-500">{note}</div>}
  </div>
);

const TONES = {
  gray: 'bg-slate-100 text-slate-700', blue: 'bg-blue-50 text-blue-800', amber: 'bg-amber-50 text-amber-800',
  green: 'bg-emerald-50 text-emerald-800', red: 'bg-red-50 text-red-800', violet: 'bg-violet-50 text-violet-800',
};
const STATUS_TONE = {
  new: 'blue', accepted: 'violet', preparing: 'amber', ready: 'green', completed: 'gray', rejected: 'red', cancelled: 'red',
  connected: 'green', disconnected: 'gray', error: 'red', approved: 'green', pending: 'amber', suspended: 'red', active: 'green',
  trialing: 'blue', expired: 'red', past_due: 'amber', paid: 'green', failed: 'red', created: 'gray', synced: 'green',
  unsupported: 'amber', disabled: 'gray', open: 'amber', answered: 'green', closed: 'gray', processed: 'green', received: 'amber', done: 'green', running: 'blue',
};
export const Badge = ({ status, tone, children }) => (
  <span className={cx('inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-current/10 ring-inset', TONES[tone || STATUS_TONE[status] || 'gray'])}>
    <span className="size-1.5 rounded-full bg-current opacity-70" />{children ?? title(status)}
  </span>
);

export const Platform = ({ id }) => (
  <span className="inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap">
    <span className={cx('size-2 rounded-full', platformOf(id).color)} />{platformOf(id).label}
  </span>
);

export const Skeleton = ({ rows = 4 }) => (
  <div className="space-y-3 py-1" aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-slate-200/70" />)}
  </div>
);

export const Empty = ({ icon: Icon = Inbox, title: heading, children }) => (
  <div className="flex flex-col items-center px-6 py-12 text-center">
    <div className="mb-3 rounded-xl bg-white p-3 shadow-card"><Icon className="size-5 text-slate-500" /></div>
    <p className="font-medium">{heading}</p>
    {children && <div className="mt-1 max-w-md text-sm text-slate-500">{children}</div>}
  </div>
);

export const Alert = ({ tone = 'amber', children, className }) => (
  <div role="status" className={cx('flex gap-2 rounded-lg px-4 py-3 text-sm', TONES[tone], className)}>
    <AlertCircle className="mt-0.5 size-4 shrink-0" /><div>{children}</div>
  </div>
);

export function Field({ label, hint, children, className }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export const Input = ({ label, hint, className, ...props }) => (
  <Field label={label} hint={hint} className={className}><input className="input" {...props} /></Field>
);

export const Select = ({ label, options, className, ...props }) => {
  const select = (
    <select className="input" {...props}>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  );
  return label ? <Field label={label} className={className}>{select}</Field> : <div className={className}>{select}</div>;
};

export function Modal({ title: heading, onClose, children, wide }) {
  const id = useId();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-ink/50 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby={id} className={cx('card animate-rise !shadow-raised my-8 w-full', wide ? 'max-w-2xl' : 'max-w-md')}>
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 id={id} className="font-semibold">{heading}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="size-4" /></button>
        </header>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Overlays() {
  const { toasts, dialog, answer } = useUI();
  return (
    <>
      {dialog && (
        <Modal title={dialog.title} onClose={() => answer(false)}>
          <p className="text-sm text-slate-600">{dialog.message}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => answer(false)}>Cancel</Button>
            <Button variant={dialog.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>{dialog.confirmLabel || 'Confirm'}</Button>
          </div>
        </Modal>
      )}
      <div className="fixed right-4 bottom-4 z-50 flex w-80 max-w-[90vw] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="animate-rise card flex items-start gap-2 p-3 text-sm shadow-lg">
            {t.type === 'error' ? <AlertCircle className="size-5 shrink-0 text-red-600" /> : <CheckCircle2 className="size-5 shrink-0 text-emerald-600" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** columns: [header, (row) => cell, className?] */
export function Table({ columns, rows, empty = 'Nothing here yet', keyOf = (r) => r.id }) {
  if (!rows?.length) return <Empty title={empty} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
          <tr>{columns.map(([h]) => <th key={h} className="h-10 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={keyOf(r) ?? i} className="transition-colors hover:bg-slate-50/80">
              {columns.map(([h, render, className]) => <td key={h} className={cx('px-3 py-3.5 first:pl-5 last:pr-5 align-middle', className)}>{render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const useGet = (url, params, options) => useQuery({
  queryKey: [url, params ?? null],
  queryFn: async () => (await api.get(url, { params })).data,
  ...options,
});

/** Mutation with toast feedback; refreshes every active query on success. */
export function useAction(fn, { success, onSuccess } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (res, vars) => {
      const message = success ?? res?.data?.message;
      if (message) toast(message);
      client.invalidateQueries();
      onSuccess?.(res?.data, vars);
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
}

/** Renders loading and error states, then children(data). */
export function Load({ query, rows, children }) {
  if (query.isPending) return <Skeleton rows={rows} />;
  if (query.isError && !query.data) {
    return <Alert tone="red">{errorMessage(query.error)} <button className="font-medium underline" onClick={() => query.refetch()}>Retry</button></Alert>;
  }
  return children(query.data);
}

/** Minimal form state: const [v, bind, setV] = useForm({...}) */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const bind = (name) => ({
    name,
    value: values[name] ?? '',
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })),
  });
  return [values, bind, setValues];
}

export const initials = (name) => String(name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export const Avatar = ({ name, className }) => (
  <span aria-hidden="true" className={cx('flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700', className)}>{initials(name)}</span>
);

export const SearchInput = ({ className, ...props }) => (
  <div className={cx('relative', className)}>
    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
    <input type="search" className="input !pl-9" {...props} />
  </div>
);

/** options: [value, label, count?] */
export const Segmented = ({ label, options, value, onChange }) => (
  <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg bg-slate-200/60 p-0.5">
    {options.map(([v, text, count]) => (
      <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
        className={cx('flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition', value === v ? 'bg-white text-ink shadow-xs' : 'text-slate-600 hover:text-ink')}>
        {text}{count > 0 && <span className="rounded-full bg-slate-100 px-1.5 text-[11px]">{count}</span>}
      </button>
    ))}
  </div>
);

export const Switch = ({ checked, onChange, label, disabled }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
    className={cx('relative h-5 w-9 shrink-0 rounded-full transition disabled:opacity-50', checked ? 'bg-emerald-600' : 'bg-slate-300')}>
    <span className={cx('absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform', checked && 'translate-x-4')} />
  </button>
);

export const IconButton = ({ label, icon: Icon, className, ...props }) => (
  <button type="button" aria-label={label} title={label} className={cx('inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-ink', className)} {...props}>
    <Icon className="size-4" />
  </button>
);

/** Settings-style row: explanation on the left, form on the right. */
export const FormSection = ({ title: heading, description, children }) => (
  <section className="grid gap-4 border-b border-slate-200 py-8 first:pt-0 last:border-0 lg:grid-cols-[18rem_1fr] lg:gap-10">
    <div>
      <h2 className="font-semibold">{heading}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </div>
    <div className="card p-6">{children}</div>
  </section>
);
