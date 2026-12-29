import { create } from 'zustand';

let nextId = 0;
export const useUI = create((set, get) => ({
  toasts: [],
  dialog: null,
  toast(message, type = 'success') {
    const id = ++nextId;
    set({ toasts: [...get().toasts, { id, message, type }] });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), type === 'error' ? 6000 : 3500);
  },
  confirm(options) {
    return new Promise((resolve) => set({ dialog: { ...options, resolve } }));
  },
  answer(value) {
    get().dialog?.resolve(value);
    set({ dialog: null });
  },
}));

export const toast = (m, t) => useUI.getState().toast(m, t);
export const confirmAction = (o) => useUI.getState().confirm(o);
