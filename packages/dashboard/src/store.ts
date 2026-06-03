import { create } from 'zustand';

interface User {
  userId: string;
  tier: string;
  email: string;
}

interface AppState {
  apiKey: string | null;
  user: User | null;
  setApiKey: (key: string) => void;
  setUser: (user: User) => void;
  logout: () => void;
}

export const useStore = create<AppState>((set) => ({
  apiKey: localStorage.getItem('txrelay_api_key'),
  user: null,
  setApiKey: (key) => {
    localStorage.setItem('txrelay_api_key', key);
    set({ apiKey: key });
  },
  setUser: (user) => set({ user }),
  logout: () => {
    localStorage.removeItem('txrelay_api_key');
    set({ apiKey: null, user: null });
  },
}));
