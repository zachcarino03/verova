/**
 * Builds the system prompt and user prompt for document generation/updates.
 *
 * @param {string} documentType  - e.g. "essay", "cover letter", "resume", "bio"
 * @param {object} profile       - the parsed profile object from db
 * @param {Array}  conversation  - array of { role, content } objects
 * @param {string} [instruction] - optional update instruction, e.g. "make it less formal"
 * @param {string} [currentDoc]  - optional existing document text (for updates)
 * @returns {{ system: string, user: string }}
 */
function buildGeneratorPrompt({ documentType, profile, conversation, instruction, currentDoc }) {
  const system = `You are a world-class personal writer.

Your only job is to write documents that sound like the specific person you've been given — not like an AI, not like a template.

Core rules:
- Use their actual phrases and words — pull directly from their raw quotes when possible
- Mirror their exact tone: if they're casual, write casual; if reflective, write reflective
- Use their real, specific stories — not vague summaries or generalizations
- NEVER use generic AI phrases: "passionate about", "dedicated professional", "results-driven", "leverage", "utilize", "synergy", "impactful"
- Slightly imperfect and human > polished and generic
- It should feel like THEY wrote it on their best day
- Be specific. Specificity is what makes writing feel real.
- Do not add a preamble, explanation, or sign-off — output ONLY the document itself`;

  const profileBlock = Object.keys(profile).length > 0
    ? `User Profile:
${JSON.stringify(profile, null, 2)}`
    : `User Profile: (still being built — use conversation context)`;

  const conversationBlock = conversation
    .map(m => `${m.role === 'user' ? 'Person' : 'Verova'}: ${m.content}`)
    .join('\n\n');

  let userPrompt;

  if (instruction && currentDoc) {
    // Update mode — refine existing document based on instruction
    userPrompt = `${profileBlock}

Full Conversation:
${conversationBlock}

Current Document:
${currentDoc}

Update instruction: "${instruction}"

Apply the update instruction to the document above. Keep everything that wasn't asked to change. Output ONLY the updated document — no explanation, no preamble.`;
  } else {
    // Generation mode — write from scratch
    userPrompt = `${profileBlock}

Full Conversation:
${conversationBlock}

Write a ${documentType} for this person now. Output ONLY the document — no explanation, no preamble, no sign-off.`;
  }

  return { system, user: userPrompt };
}

/**
 * Returns a short profile-extraction prompt to run after each chat message.
 * Claude will return a JSON object with any newly discovered profile fields.
 *
 * @param {Array}  conversation - full conversation history
 * @param {object} currentProfile - what we already know
 * @returns {string} prompt string
 */
function buildProfileExtractionPrompt(conversation, currentProfile) {
  const conversationBlock = conversation
    .map(m => `${m.role === 'user' ? 'Person' : 'Verova'}: ${m.content}`)
    .join('\n\n');

  return `You are a profile extractor. Read this conversation and extract or update profile information about the person.

Return ONLY a valid JSON object with any of these keys (only include keys where you found new or updated info):
- "traits": array of personality traits or characteristics
- "experiences": array of notable experiences, jobs, or life events mentioned
- "values": array of things they clearly care about
- "goals": array of goals, ambitions, or things they want
- "tone": string describing their natural communication style (e.g. "casual and self-deprecating", "direct and confident")
- "raw_quotes": array of their exact memorable phrases or sentences (verbatim)

Current profile (do not repeat what's already here unless updating it):
${JSON.stringify(currentProfile, null, 2)}

Conversation:
${conversationBlock}

Return ONLY the JSON object. No explanation. If nothing new was found, return {}.`;
}

module.exports = { buildGeneratorPrompt, buildProfileExtractionPrompt };
