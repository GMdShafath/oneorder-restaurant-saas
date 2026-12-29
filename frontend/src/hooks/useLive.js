// Live updates by polling (works on any shared host; no WebSockets needed).
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useGet } from '../components/ui';
import { toast } from '../store/ui';
import { PLATFORMS } from '../lib/format';

export const useAlerts = create((set) => ({
  sound: localStorage.getItem('oo_sound') === '1',
  async enable(on) {
    localStorage.setItem('oo_sound', on ? '1' : '0');
    set({ sound: on });
    if (on) {
      beep();
      if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    }
  },
}));

let audio;
export function beep() {
  try {
    audio ||= new AudioContext();
    audio.resume();
    [0, 0.22, 0.44].forEach((offset, i) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = i === 1 ? 1175 : 880;
      gain.gain.setValueAtTime(0.25, audio.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + offset + 0.18);
      osc.connect(gain).connect(audio.destination);
      osc.start(audio.currentTime + offset);
      osc.stop(audio.currentTime + offset + 0.2);
    });
  } catch { /* audio is best-effort */ }
}

export const useLiveQuery = (enabled = true) => useGet('/orders/live', undefined, {
  enabled,
  refetchInterval: (q) => (q.state.data?.pollSeconds || 10) * 1000,
  refetchIntervalInBackground: true,
});

/** Mounted once in the layout. Kitchens are alerted when an order is accepted, others when it arrives. */
export function useOrderAlerts(user, enabled) {
  const query = useLiveQuery(enabled);
  const seen = useRef(null);
  const watch = user?.role === 'kitchen' ? 'accepted' : 'new';
  useEffect(() => {
    if (!query.data) return;
    const current = query.data.orders.filter((o) => o.status === watch);
    const fresh = seen.current ? current.filter((o) => !seen.current.has(o.id)) : [];
    seen.current = new Set([...(seen.current || []), ...current.map((o) => o.id)]);
    for (const o of fresh) {
      const text = `${o.is_mock ? 'DEMO ' : ''}${PLATFORMS[o.provider].label} order ${o.order_number}`;
      toast(`New order: ${text}`);
      if (useAlerts.getState().sound) {
        beep();
        if ('Notification' in window && Notification.permission === 'granted') new Notification('OneOrder: new order', { body: text, tag: `order-${o.id}` });
      }
    }
    document.title = current.length ? `(${current.length}) OneOrder` : 'OneOrder';
  }, [query.data, watch]);
  useEffect(() => () => { document.title = 'OneOrder'; }, []);
  return query;
}
