import { create } from 'zustand';

// The access token lives in memory only; the refresh token is an httpOnly cookie.
export const useAuth = create((set) => ({
  ready: false,
  token: null,
  user: null,
  setSession: ({ accessToken, user }) => set({ token: accessToken, user, ready: true }),
  clear: () => set({ token: null, user: null, ready: true }),
}));

export const can = (user, permission) => !!user?.permissions?.includes(permission);
export const homeFor = (user) => {
  if (user.role === 'super_admin') return '/admin';
  return user.role === 'kitchen' ? '/app/kitchen' : '/app';
};
