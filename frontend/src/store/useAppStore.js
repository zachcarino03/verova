import { create } from 'zustand';
import { STORAGE } from '../constants/storage';

// Global app-level state: subscription, theme, user.
// Eliminates prop drilling of isPro/isLight through the component tree.

export const useAppStore = create((set) => ({
  isPro: localStorage.getItem(STORAGE.IS_PRO) === '1',
  isLight: document.documentElement.classList.contains('light'),
  subscription: { plan: 'free', current_period_ends_at: null },

  setIsPro: (isPro) => {
    set({ isPro });
    if (isPro) {
      localStorage.setItem(STORAGE.IS_PRO, '1');
      if (!localStorage.getItem(STORAGE.THEME)) document.documentElement.classList.add('gold');
    } else {
      localStorage.removeItem(STORAGE.IS_PRO);
      document.documentElement.classList.remove('gold');
    }
  },

  setSubscription: (subscription) => set({ subscription }),

  toggleTheme: () => {
    const next = !document.documentElement.classList.contains('light');
    document.documentElement.classList.toggle('light', next);
    localStorage.setItem(STORAGE.THEME, next ? 'light' : 'dark');
    set({ isLight: next });
    // Force Safari to repaint backdrop-filter layers and background-clip:text
    // gradients, which don't always invalidate when only CSS variables change.
    requestAnimationFrame(() => {
      document.querySelectorAll('[style*="backdrop-filter"], .ds-nav-island').forEach(el => {
        el.style.willChange = 'transform';
        void el.offsetHeight;
        el.style.willChange = '';
      });
    });
  },
}));
