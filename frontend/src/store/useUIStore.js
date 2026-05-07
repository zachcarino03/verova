import { create } from 'zustand';

// UI-only state: modals, drawers, mobile tab — no business logic.
// Eliminates the 8-10 showX boolean useState flags scattered across HomePage.

export const useUIStore = create((set) => ({
  // Modals
  showModal: false,
  modalInitialTab: 'new',
  showUpgradeModal: false,
  showFeedbackModal: false,
  showVoiceCompleteModal: false,

  // Mobile
  mobileSearchOpen: false,
  sidebarCollapsed: false,

  // Setters
  openModal: (tab = 'new') => set({ showModal: true, modalInitialTab: tab }),
  closeModal: () => set({ showModal: false }),
  openUpgradeModal: () => set({ showUpgradeModal: true }),
  closeUpgradeModal: () => set({ showUpgradeModal: false }),
  openFeedbackModal: () => set({ showFeedbackModal: true }),
  closeFeedbackModal: () => set({ showFeedbackModal: false }),
  openVoiceCompleteModal: () => set({ showVoiceCompleteModal: true }),
  closeVoiceCompleteModal: () => set({ showVoiceCompleteModal: false }),
  setMobileSearchOpen: (open) => set({ mobileSearchOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
}));
