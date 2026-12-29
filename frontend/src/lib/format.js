const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
export const inr = (n) => money.format(Number(n || 0));
export const dateTime = (v) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const day = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const title = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const PLATFORMS = {
  swiggy: { label: 'Swiggy', color: 'bg-orange-500' },
  zomato: { label: 'Zomato', color: 'bg-rose-600' },
  magicpin: { label: 'Magicpin', color: 'bg-violet-600' },
  website: { label: 'Own website', color: 'bg-sky-600' },
};
/** Apps the owner added by name arrive as "app:<name>". */
export const platformOf = (id) => PLATFORMS[id] || { label: String(id || '').replace(/^app:/, ''), color: 'bg-teal-600' };
/** Filter options: the listed platforms plus any added app seen on these orders. */
export const platformOptions = (orders = []) => [...new Set([...Object.keys(PLATFORMS), ...orders.map((o) => o.provider)])].map((id) => [id, platformOf(id).label]);
export const duration = (m) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`);
export const minutesSince = (v, now = Date.now()) => Math.max(0, Math.floor((now - new Date(v).getTime()) / 60000));
