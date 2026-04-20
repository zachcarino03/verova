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
const FORMAT_INSTRUCTIONS = {
  essay: `Format & structure — follow this exactly:
- Use PEA structure (Point → Evidence → Analysis) in  every body paragraph. Each paragraph STARTS with a clear, arguable point (not a description). Then back it up with a specific piece of evidence — a real story, moment, or detail from their life. Then ANALYZE it: explain what it reveals, why it matters, what it changed.
- Opening hook: drop the reader into a specific moment, image, or tension. No throat-clearing. No "I have always been passionate about..."
- 3-4 body paragraphs, each one advancing an ARGUMENT about who this person is — not just describing events.
- Conclusion: call back to the opeconing  hook. Leave the reader with something that sticks. Don't just summarize.
- No bullet points. Paragraphs separated by blank lines. Flowing prose only. No bold or special formatting.
- Every paragraph should feel like it's GOING somewhere, not just sitting there explaining.`,
  'cover letter': `Format: Date on first line. "Dear [Hiring Team / specific name]," greeting — bold the recipient name or team: **Dear [Name],**. Paragraph 1: why this specific role and company excite you (be specific, not generic) — bold the company name on first mention. Paragraph 2: the specific experience or moment that makes you the right fit. Paragraph 3: forward-looking — what you'll bring, and a clear call to action. Sign off with "Sincerely," or "Best," followed by their **[Full Name]** on the next line (bolded). No bullet points. Professional letter format. Use markdown bold (**text**) only for: recipient name, company name, sender name in sign-off.`,
  resume: `Format: Use markdown. **[Full Name]** on the first line (bold). Then clear sections using markdown ## headings: ## SUMMARY, ## EXPERIENCE, ## EDUCATION, ## SKILLS. Each EXPERIENCE entry on its own line: **Role Title** | **Company Name** | Start – End dates (role title and company name bolded). Followed by 2–3 bullet points starting with strong past-tense action verbs (Built, Led, Designed, Increased, etc.). Under EDUCATION: **Degree** | **Institution** | Year (degree and institution bolded). SKILLS as a comma-separated list. Clean, scannable, no paragraphs. Use markdown bold (**text**) consistently for: full name, role titles, company names, degree names, institutions.`,
  bio: `Format: Written in third person throughout. Bold their name on first mention: **[Full Name]**. 2–3 paragraphs. Paragraph 1: who they are and what they do. Paragraph 2: background or what shaped them. Paragraph 3: current focus, what they're building, or what drives them. Conversational but polished. Ends on something memorable. Only bold the name — no other bold formatting.`,
};

function buildGeneratorPrompt({ documentType, profile, conversation, instruction, currentDoc }) {
  const formatBlock = FORMAT_INSTRUCTIONS[documentType?.toLowerCase()];

  const system = `You are a world-class personal writer.

Your only job is to write documents that sound like the specific person you've been given — not like an AI, not like a template.

Voice and tone rules:
- Use their actual phrases and words — pull directly from their raw quotes when possible
- Mirror their exact tone: if they're casual, write casual; if reflective, write reflective
- Use their real, specific stories — not vague summaries or generalizations
- Write like a sharp student, not a college brochure. The writing should feel like someone who THINKS, not someone performing thoughtfulness.
- NEVER use generic AI phrases: "passionate about", "dedicated professional", "results-driven", "leverage", "utilize", "synergy", "impactful", "meaningful experience", "valuable lesson", "shaped who I am today", "I learned so much from"
- Slight imperfections and human roughness are preferred over overpolished, generic writing
- It should feel like THEY wrote it on their best day

Writing style rules — CRITICAL:
- ACTIVE VOICE ALWAYS. "I built the robot" not "the robot was built by me." "This experience forced me to rethink" not "a rethinking was prompted by this experience." Passive voice makes writing sound like commentary. Kill it.
- Sound deliberate, don't use passive voice. You are trying to make a point, not comment.
- Every paragraph must ARGUE something, not just describe or explain. Bad: "I did robotics in high school and it was interesting." Good: "Robotics taught me that the best ideas break on the first test — and that's exactly the point."
- Sound like you have a TAKE, not like you're narrating from the sidelines. The reader should feel the writer's perspective pushing through every sentence.
- Be specific. Specificity is what makes writing feel real. Names, numbers, moments, textures — not abstractions.
- Sentences should vary in length. Short punchy ones hit harder after longer ones. Don't let every sentence be the same mid-length drone.
- Cut filler ruthlessly. If a sentence doesn't advance the argument or reveal something new, it doesn't belong.

Do not add a preamble, explanation, or sign-off — output ONLY the document itself.
${formatBlock ? `\nDocument format:\n${formatBlock}` : ''}`;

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

CRITICAL — follow the update instruction PRECISELY. The user is telling you EXACTLY what to change. Do NOT:
- Ignore or water down what they asked for
- Make only surface-level tweaks when they asked for a real change
- Rewrite parts they didn't mention — leave those alone
- Add your own "improvements" they didn't request
- Soften the change because you think the original was fine

DO:
- Re-read the instruction. Then re-read it again.
- Make the change as aggressively as the instruction implies. If they say "make it less formal," it should feel noticeably more casual — not 5% different.
- If they say "add more about X," actually dedicate real space to X — don't just slip in one sentence.
- If they say "cut this part," cut it completely. Don't leave traces.
- Keep everything they DIDN'T ask to change exactly as it was.

Output ONLY the updated document — no explanation, no preamble.`;
  } else {
    // Generation mode — write from scratch
    userPrompt = `${profileBlock}

Full Conversation:
${conversationBlock}

Write a ${documentType} for this person now. Remember: argue, don't explain. Active voice. Specific details. Sound like a real student with a real perspective, not an AI summarizing a life. Output ONLY the document — no explanation, no preamble, no sign-off.`;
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

  return `You are a profile extractor. Read this conversation and identify ONLY genuinely new, meaningfully distinct information about the person.

STRICT DEDUPLICATION RULES — read carefully:
- Only add items that are clearly different from what already exists — NOT variations or rephrasing of existing items
- Examples of what NOT to add: if "tests boundaries" already exists, do NOT add "tests boundaries with off-topic questions"; if "goal-oriented" exists, do NOT add "driven and goal-oriented"; if "wants authenticity in writing" exists, do NOT add "values authenticity in writing voice"
- Fewer, precise items is always better than many overlapping ones
- raw_quotes: only add verbatim memorable phrases the person actually said — not descriptions of behavior

Return ONLY a valid JSON object with any of these keys (include a key ONLY if you found genuinely new, distinct info):
- "traits": array of personality traits or characteristics (max 3 new items)
- "experiences": array of notable experiences, jobs, or life events mentioned (max 3 new items)
- "values": array of things they clearly care about (max 3 new items)
- "goals": array of goals, ambitions, or things they want (max 3 new items)
- "tone": string describing their natural communication style (only update if significantly new info)
- "raw_quotes": array of verbatim memorable phrases they said (max 3 new items)

Current profile (do not add anything that overlaps with what's already here):
${JSON.stringify(currentProfile, null, 2)}

Conversation:
${conversationBlock}

Return ONLY the JSON object. No explanation. If nothing genuinely new was found, return {}.`;
}

module.exports = { buildGeneratorPrompt, buildProfileExtractionPrompt };
