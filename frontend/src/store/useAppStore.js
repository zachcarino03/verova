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

  // Guided "first project" tutorial shown to brand-new users right after
  // profile onboarding. step: 'home-create' | 'modal-setup' | 'project-chat'
  // | 'project-doc' | 'project-voice' | 'project-profile' | 'summary'
  tutorial: { active: false, step: null },
  startTutorial: () => set({ tutorial: { active: true, step: 'home-create' } }),
  setTutorialStep: (step) => set({ tutorial: { active: true, step } }),
  finishTutorial: () => {
    localStorage.setItem(STORAGE.TOUR_HOME_DONE, 'true');
    localStorage.setItem(STORAGE.TOUR_PROJECT_DONE, 'true');
    localStorage.setItem(STORAGE.TOUR_DOC_DONE, 'true');
    // Let the "you're set" moment land before the upgrade ask appears.
    set({ tutorial: { active: false, step: null } });
    setTimeout(() => set({ showUpgradeModal: true }), 400);
  },

  showUpgradeModal: false,
  setShowUpgradeModal: (showUpgradeModal) => set({ showUpgradeModal }),

  toggleTheme: () => {
    const doc = document.documentElement;
    const next = !doc.classList.contains('light');

    // Freeze all CSS transitions BEFORE toggling the theme class so that
    // background and text colours update in the same paint frame (no flash
    // where the bg flips light before the text does). Works identically in
    // Chrome and Safari. (.theme-switching sets transition:none !important)
    doc.classList.add('theme-switching');
    doc.classList.toggle('light', next);
    localStorage.setItem(STORAGE.THEME, next ? 'light' : 'dark');
    set({ isLight: next });

    // One rAF later: remove the freeze so future hover/focus transitions
    // resume normally, and force-repaint Safari backdrop-filter layers.
    requestAnimationFrame(() => {
      doc.classList.remove('theme-switching');
      // Safari doesn't always invalidate backdrop-filter / background-clip:text
      // layers when only the ancestor class changes — nudge them manually.
      document.querySelectorAll('[style*="backdrop-filter"], .ds-nav-island').forEach(el => {
        el.style.willChange = 'transform';
        void el.offsetHeight;
        el.style.willChange = '';
      });
    });
  },
}));
