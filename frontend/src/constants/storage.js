// Central registry of all localStorage keys used in the app.
// Always use these constants — never hardcode key strings directly.

export const STORAGE = {
  // Theme & appearance
  THEME: 'verova_theme',
  IS_PRO: 'verova_is_pro',

  // Onboarding tours
  TOUR_HOME_DONE: 'verova_tour_done',
  TOUR_PROJECT_DONE: 'verova_project_tour_done',
  TOUR_DOC_DONE: 'verova_doc_tour_done',

  // One-time modals
  VOICE_COMPLETE_SEEN: 'verova_voice_complete_seen',

  // Auth / legal
  TERMS_ACCEPTED: 'verova_terms_accepted',

  // Admin
  ADMIN_CREDIT_BALANCE: 'verova_admin_credit_balance',

  // Onboarding profile setup
  PROFILE_ONBOARDING_DONE: 'verova_profile_onboarding_done',

  // Per-project keys (call as functions so the key includes the project ID)
  emailSource: (projectId) => `email_source_${projectId}`,
  critique: (projectId) => `critique_${projectId}`,
  versions: (projectId) => `versions_${projectId}`,
  photo: (projectId) => `photo_${projectId}`,
  insightShown: (projectId) => `verova_insight_shown_${projectId}`,
  profileBadgeSeen: (projectId) => `verova_profile_badge_seen_${projectId}`,
};
