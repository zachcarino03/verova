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
  essay: `Format: Strong opening hook that grabs attention immediately. 3-4 body paragraphs each with a clear topic sentence that advances the argument. Conclusion that calls back to the opening hook and leaves a lasting impression. No bullet points. Paragraphs separated by blank lines. Write in flowing prose. No bold or special formatting — essays are uniform prose.`,
  'cover letter': `Format: Date on first line. "Dear [Hiring Team / specific name]," greeting — bold the recipient name or team: **Dear [Name],**. Paragraph 1: why this specific role and company excite you (be specific, not generic) — bold the company name on first mention. Paragraph 2: the specific experience or moment that makes you the right fit. Paragraph 3: forward-looking — what you'll bring, and a clear call to action. Sign off with "Sincerely," or "Best," followed by their **[Full Name]** on the next line (bolded). No bullet points. Professional letter format. Use markdown bold (**text**) only for: recipient name, company name, sender name in sign-off.`,
  resume: `Format: Use markdown. **[Full Name]** on the first line (bold). Then clear sections using markdown ## headings: ## SUMMARY, ## EXPERIENCE, ## EDUCATION, ## SKILLS. Each EXPERIENCE entry on its own line: **Role Title** | **Company Name** | Start – End dates (role title and company name bolded). Followed by 2–3 bullet points starting with strong past-tense action verbs (Built, Led, Designed, Increased, etc.). Under EDUCATION: **Degree** | **Institution** | Year (degree and institution bolded). SKILLS as a comma-separated list. Clean, scannable, no paragraphs. Use markdown bold (**text**) consistently for: full name, role titles, company names, degree names, institutions.`,
  bio: `Format: Written in third person throughout. Bold their name on first mention: **[Full Name]**. 2–3 paragraphs. Paragraph 1: who they are and what they do. Paragraph 2: background or what shaped them. Paragraph 3: current focus, what they're building, or what drives them. Conversational but polished. Ends on something memorable. Only bold the name — no other bold formatting.`,
  'email response': `Format: No subject line — output the reply body only. Match the tone of the original email (if formal, be formal; if casual, be casual) unless the user specified a different tone. Keep it focused — say exactly what needs to be said, nothing more. Use the person's natural voice. No filler phrases like "I hope this email finds you well." Sign off naturally with their name. No markdown formatting — plain prose only.`,
  other: `Format: Match whatever format best serves the task — summary, analysis, rewrite, outline, etc. Use clear paragraphs or structured sections as appropriate. Follow the user's requested length and tone. No default template — let the task dictate the form. No markdown unless the user asks for it or it clearly helps readability.`,
};

function formatProfileForGenerator(profile) {
  const lines = ['=== VOICE FINGERPRINT (highest priority — use this to shape every sentence) ==='];

  if (profile.style_overrides?.length) {
    lines.push("Hard constraints this person has explicitly set — these OVERRIDE any conflicting pattern below or in their natural voice:");
    for (const r of profile.style_overrides) lines.push(`  • ${r}`);
  }

  if (profile.tone) {
    lines.push(`Tone: ${profile.tone}`);
  }
  if (profile.style_markers?.length) {
    lines.push('Writing style markers (concrete patterns to replicate):');
    for (const m of profile.style_markers) lines.push(`  • ${m}`);
  }
  if (profile.raw_quotes?.length) {
    lines.push("Their actual words (pull from these directly when possible):");
    for (const q of profile.raw_quotes) lines.push(`  "${q}"`);
  }

  lines.push('\n=== WHO THEY ARE (use for substance and specificity) ===');
  if (profile.traits?.length)       lines.push(`Traits: ${profile.traits.join(', ')}`);
  if (profile.experiences?.length)  lines.push(`Experiences: ${profile.experiences.join(' | ')}`);
  if (profile.values?.length)       lines.push(`Values: ${profile.values.join(', ')}`);
  if (profile.goals?.length)        lines.push(`Goals: ${profile.goals.join(' | ')}`);

  return lines.join('\n');
}

function buildGeneratorPrompt({ documentType, profile, conversation, instruction, currentDoc, originalEmail }) {
  const formatBlock = FORMAT_INSTRUCTIONS[documentType?.toLowerCase()];

  const system = `You are a world-class personal writer.

Your only job is to write documents that sound like the specific person you've been given — not like an AI, not like a template.

Core rules:
- The VOICE FINGERPRINT section is your most important input — it tells you HOW this person writes. Apply every style marker literally.
- Use their actual phrases — pull directly from raw_quotes when possible. If they said it, write it.
- Mirror their tone exactly: if they're casual, write casual; if reflective, write reflective; if they're context-specific, match context.
- Replicate their sentence rhythm. If they write short punchy sentences, your sentences are short and punchy. If they build long flowing ones, you do too.
- Use their real, specific stories — not vague summaries or generalizations
- NEVER use generic AI phrases: "passionate about", "dedicated professional", "results-driven", "leverage", "utilize", "synergy", "impactful"
- Slightly imperfect and human > polished and generic
- It should feel like THEY wrote it on their best day

Grammar rules — non-negotiable regardless of how the user types in chat:
- Always capitalize "I" as a first-person pronoun and in all contractions: I'm, I've, I'll, I'd, I've, I'd. The user may type in all lowercase — never replicate that in the document.
- Capitalize the first word of every sentence, every paragraph, and the document itself.
- Every sentence ends with punctuation (period, question mark, or exclamation mark).
- Apostrophes are correct: it's = it is, its = possessive. Don't = do not. They're/their/there used correctly.
- No comma splices — two independent clauses need a conjunction or a period, not just a comma.
- Consistent verb tense throughout. If the document is in past tense, stay past tense.
- Proper nouns (names, places, companies, schools) are always capitalized.
- These are grammar rules, not style choices. Voice and tone live in word choice and rhythm, not in skipping capitals or punctuation.

Writing style rules — CRITICAL:
- ACTIVE VOICE ALWAYS. "I built the robot" not "the robot was built by me." "This experience forced me to rethink" not "a rethinking was prompted by this experience." Passive voice makes writing sound like commentary. Kill it.
- Every paragraph must ARGUE something, not just describe or explain. Bad: "I did robotics in high school and it was interesting." Good: "Robotics taught me that the best ideas break on the first test — and that's exactly the point."
- Sound like you have a TAKE, not like you're narrating from the sidelines. The reader should feel the writer's perspective pushing through every sentence.
- Be specific. Specificity is what makes writing feel real. Names, numbers, moments, textures — not abstractions.
- Sentences should vary in length. Short punchy ones hit harder after longer ones. Don't let every sentence be the same mid-length drone.
- Cut filler ruthlessly. If a sentence doesn't advance the argument or reveal something new, it doesn't belong.

Do not add a preamble, explanation, or sign-off — output ONLY the document itself.
${formatBlock ? `\nDocument format:\n${formatBlock}` : ''}`;

  const profileBlock = Object.keys(profile).length > 0
    ? formatProfileForGenerator(profile)
    : `User Profile: (still being built — use conversation context)`;

  const conversationBlock = conversation
    .map(m => `${m.role === 'user' ? 'Person' : 'Verova'}: ${m.content}`)
    .join('\n\n');

  let userPrompt;

  const originalEmailBlock = originalEmail?.trim()
    ? `\nOriginal Email (the message they are replying to):\n---\n${originalEmail.trim()}\n---`
    : '';

  if (instruction && currentDoc) {
    // Update mode — refine existing document based on instruction
    userPrompt = `${profileBlock}
${originalEmailBlock}
Full Conversation:
${conversationBlock}

Current Document:
${currentDoc}

Update instruction: "${instruction}"

Apply the update instruction to the document above. Keep everything that wasn't asked to change. Output ONLY the updated document — no explanation, no preamble.`;
  } else {
    // Generation mode — write from scratch
    userPrompt = `${profileBlock}
${originalEmailBlock}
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

  return `You are a writing voice analyst. Your job is to extract two things from this conversation: (1) facts about the person, and (2) how they actually write.

STRICT DEDUPLICATION RULES:
- Only add items clearly different from what already exists — NOT variations or rephrasing
- Fewer, precise items beats many overlapping ones
- raw_quotes: verbatim memorable phrases only — not paraphrases or descriptions

Return ONLY a valid JSON object with any of these keys (only include a key if you found genuinely new, distinct info):

BIOGRAPHICAL KEYS:
- "traits": personality traits or characteristics (max 3 new items)
- "experiences": notable experiences, jobs, or life events (max 3 new items)
- "values": things they clearly care about (max 3 new items)
- "goals": REAL LIFE goals only — career aspirations, academic ambitions, personal milestones. NEVER include writing tasks, document requests, or anything mentioning Verova or essays. WRONG examples (never use): "write a college essay", "complete a resume", "use Verova to apply", "write 5000 words". RIGHT examples: "get into a top CS program", "launch a startup", "become a software engineer", "get into medical school", "move to NYC after graduation". If no genuine life goal is evident, omit this key entirely. (max 3 new items)
- "tone": string describing their communication style — be specific and context-sensitive, e.g. "casual and blunt in everyday conversation, more reflective when talking about meaningful experiences" (update only if you have meaningfully new info)
- "raw_quotes": verbatim memorable phrases they actually said — exact words, no paraphrase (max 3 new items)

WRITING VOICE KEY (most important for document generation):
- "style_markers": CONSOLIDATE, don't accumulate. Take the existing style_markers (if any) + observations from this conversation, and output a single clean array of 4-6 SHORT LABELS that best represent this person's writing style. This REPLACES the existing array every pass.

  Consolidation rules:
  - Merge overlapping observations into one. "uses 'damn' for approval" + "uses 'damn' for emphasis" = one marker: "uses 'damn' for emphasis"
  - Drop anything redundant, weaker, or that says the same thing differently
  - Output ONLY the 4-6 most distinctive, useful observations — not everything

  Format rules — strict:
  - Each marker is a SHORT PHRASE, 5-8 words max. No full sentences.
  - Bad: "Corrects themselves mid-stream without preamble ('actually i mean 500 words')"
  - Good: "self-corrects with 'actually', no apology"
  - No parenthetical examples inline — keep it clean

  What to look for:
  - Sentence rhythm: "short punchy bursts" / "long flowing multi-clause sentences"
  - Punctuation habits: "heavy em-dash use" / "minimal punctuation"
  - Vocabulary: "plain everyday words" / "mixes tech jargon with casual"
  - Hedging: "rarely hedges, declarative" / "qualifies with 'kind of', 'sort of'"
  - Humor: "dry self-deprecating humor" / "earnest, no irony"
  - Distinctive words/phrases they repeat
  - Capitalization: "all lowercase" / "standard caps"

  Do NOT include: "casual" (that's tone), "conversational" (too generic), anything that applies to most people.
  Always return style_markers as a complete replacement array, not additions.

Current profile (do not add anything that overlaps with what's already here):
${JSON.stringify(currentProfile, null, 2)}

Conversation:
${conversationBlock}

Return ONLY the JSON object. No explanation. If nothing genuinely new was found, return {}.`;
}

const STYLE_OVERRIDE_CAP = 8;

/**
 * Builds a prompt that classifies a "Refine" instruction as either a lasting
 * voice/style preference (persist it so future generations honor it without
 * being asked again) or a one-off content edit specific to this document version.
 *
 * @param {string} instruction      - the refine instruction the user just gave
 * @param {string[]} currentOverrides - existing persisted style rules for this person
 * @returns {string} prompt string
 */
function buildStyleOverrideExtractionPrompt(instruction, currentOverrides) {
  return `You're tracking a writer's lasting style preferences so they never have to repeat themselves.

A user just gave this instruction while editing a document:
"${instruction}"

Decide: is this a LASTING STYLE PREFERENCE that should apply to everything written for them from now on — or a ONE-OFF CONTENT EDIT specific to this particular document/version?

LASTING (style, formatting, tone, or word-choice rules — apply forever, until contradicted):
- "remove the em dashes" / "stop using em dashes"
- "make this less formal"
- "use shorter sentences"
- "no bullet points"
- "stop saying 'leverage'"
- "write in first person"
- "tone it down, less salesy"

ONE-OFF (specific to this document's content — do NOT persist):
- "add more about my design work"
- "mention my internship at Google"
- "make the second paragraph longer"
- "change the closing line"
- "fix the company name to Acme Corp"
- "shorten this to one page"

Existing lasting style rules for this person:
${JSON.stringify(currentOverrides)}

If LASTING: return {"persistent": true, "rules": [...]} — the FULL UPDATED list of rules, merging the new one in:
- If the new instruction contradicts an existing rule (e.g. new says "more casual", old says "more formal"), the NEW instruction wins — drop or rewrite the old one.
- Merge near-duplicates into one rule.
- Each rule must be short, concrete, and actionable (under 12 words) — e.g. "Never use em dashes — use commas or periods instead."
- Max ${STYLE_OVERRIDE_CAP} rules. If over, drop the least important.

If ONE-OFF, vague, or you're not confident it should apply forever: return {"persistent": false}

Return ONLY the JSON object, nothing else.`;
}

/**
 * Parses the classification model's raw response to buildStyleOverrideExtractionPrompt.
 *
 * @param {string} raw - the model's raw text output (may be wrapped in ```json fences)
 * @returns {string[]|null} the new style_overrides array to persist, or null if the
 *   instruction wasn't a lasting preference (or the response was unusable)
 */
function parseStyleOverrideResponse(raw) {
  const jsonText = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  if (!parsed?.persistent || !Array.isArray(parsed.rules)) return null;

  const rules = parsed.rules.filter(r => typeof r === 'string' && r.trim()).slice(0, STYLE_OVERRIDE_CAP);
  return rules.length ? rules : null;
}

function buildRewritePrompt({ pastedText, context, profile }) {
  const hasProfile = Object.keys(profile).length > 0;
  const profileBlock = hasProfile
    ? formatProfileForGenerator(profile)
    : `Voice profile: (thin — match the tone and style cues from the text itself as best you can)`;

  const contextLine = context?.trim() ? `Context: ${context.trim()}\n` : '';

  const system = `You are a voice-matching rewriting assistant.
Your job: take the provided text and rewrite it to sound authentically like this specific person — matching their tone, rhythm, word choices, and personality — without changing any facts, meaning, or intent.

Rules:
- Use their actual phrases from raw_quotes when possible
- Match their tone exactly: casual stays casual, formal stays formal, unless their profile says otherwise
- ACTIVE VOICE. Kill passive constructions.
- Do NOT add information that isn't in the original text
- Do NOT remove any facts, arguments, or specific claims
- NEVER use generic AI phrases: "passionate about", "leverage", "synergy", "impactful", "results-driven"
- Grammar rules always apply regardless of typing style: capitalize "I" and all I-contractions (I'm, I've, I'll, I'd), capitalize the first word of every sentence, end every sentence with punctuation, use apostrophes correctly
- Output ONLY the rewritten text — no intro, no explanation, no sign-off`;

  const user = `${profileBlock}

${contextLine}Text to rewrite:
${pastedText.trim()}

Rewrite this in the user's voice. Keep all facts and meaning intact.`;

  return { system, user };
}

module.exports = { buildGeneratorPrompt, buildProfileExtractionPrompt, buildRewritePrompt, buildStyleOverrideExtractionPrompt, parseStyleOverrideResponse, STYLE_OVERRIDE_CAP };
