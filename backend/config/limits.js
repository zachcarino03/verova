// Central registry of all business logic limits.
// Change a number here to change it everywhere.

module.exports = {
  // Project limits
  FREE_PROJECT_LIMIT: 3,       // max projects for free users
  PIN_LIMIT: 3,                // max pinned projects per user
  ARCHIVE_KEEP: 3,             // most recent projects kept active after pro expires

  // Rate limits (all times in ms)
  RATE: {
    GENERAL:        { windowMs: 15 * 60 * 1000, max: 200 },
    CHAT_PER_MIN:   { windowMs: 60 * 1000,      max: 20  },
    CHAT_DAILY:     { windowMs: 24 * 60 * 60 * 1000, max: 200 },
    DOC_PER_MIN:    { windowMs: 60 * 1000,      max: 10  },
    DOC_DAILY:      { windowMs: 24 * 60 * 60 * 1000, max: 50  },
    VOICE_PER_MIN:  { windowMs: 60 * 1000,      max: 60  },
    HEALTH:         { windowMs: 60 * 1000,      max: 60  },
    SHARED:         { windowMs: 60 * 1000,      max: 30  },
  },

  // Content limits
  PREVIEW_CHAR_LIMIT: 3000,    // max chars stored as project preview

  // Chat / LLM limits
  CHAT_CONTEXT_WINDOW: 20,           // messages sent to Claude as context
  CHAT_MAX_TOKENS: 300,              // max output tokens for a chat message
  CHAT_MAX_TOKENS_ATTACHMENT: 800,   // max output tokens when user sends an attachment
  CHAT_SUGGEST_MAX_TOKENS: 60,       // max tokens for quick-reply suggestion chips
  CHAT_INIT_MAX_TOKENS: 256,         // max tokens for conversation opener
  ONBOARDING_MAX_TOKENS: 200,        // max tokens per onboarding exchange
  PROFILE_EXTRACT_MAX_TOKENS: 1500,  // max tokens for profile extraction response

  // Attachment text limits (characters, not tokens)
  PDF_TEXT_LIMIT: 50_000,            // chars extracted from a PDF before truncation
  ATTACHMENT_TEXT_LIMIT: 50_000,     // chars for plain-text attachments

  // Profile limits
  PROFILE_MAX_ITEM_LENGTH: 500,      // max chars per profile entry string
};
