const {
  buildStyleOverrideExtractionPrompt,
  parseStyleOverrideResponse,
  STYLE_OVERRIDE_CAP,
} = require('../prompts/generator');

describe('buildStyleOverrideExtractionPrompt', () => {
  test('includes the instruction and existing rules', () => {
    const prompt = buildStyleOverrideExtractionPrompt('remove the em dashes', ['No bullet points']);
    expect(prompt).toContain('"remove the em dashes"');
    expect(prompt).toContain('["No bullet points"]');
  });

  test('includes empty existing rules as []', () => {
    const prompt = buildStyleOverrideExtractionPrompt('make it less formal', []);
    expect(prompt).toContain('[]');
  });
});

describe('parseStyleOverrideResponse', () => {
  // Recorded live responses for ambiguous instructions — see PR discussion.
  test('parses a plain JSON persistent response', () => {
    const raw = '{"persistent": true, "rules": ["Never use em dashes — use commas or periods instead."]}';
    expect(parseStyleOverrideResponse(raw)).toEqual(['Never use em dashes — use commas or periods instead.']);
  });

  test('parses a ```json-fenced persistent response', () => {
    const raw = '```json\n{"persistent": true, "rules": ["Use less formal tone throughout all writing"]}\n```';
    expect(parseStyleOverrideResponse(raw)).toEqual(['Use less formal tone throughout all writing']);
  });

  test('returns null for {"persistent": false} — one-off content edits', () => {
    // e.g. "make this paragraph shorter", "make the second paragraph stronger",
    // "add more about my design work", "shorten this to one page"
    expect(parseStyleOverrideResponse('{"persistent": false}')).toBeNull();
  });

  test('returns null for malformed JSON', () => {
    expect(parseStyleOverrideResponse('not json at all')).toBeNull();
  });

  test('returns null when persistent but rules is missing or not an array', () => {
    expect(parseStyleOverrideResponse('{"persistent": true}')).toBeNull();
    expect(parseStyleOverrideResponse('{"persistent": true, "rules": "not an array"}')).toBeNull();
  });

  test('returns null when rules is an empty array', () => {
    expect(parseStyleOverrideResponse('{"persistent": true, "rules": []}')).toBeNull();
  });

  test('filters out non-string rule entries', () => {
    const raw = JSON.stringify({ persistent: true, rules: ['Be concise', 42, null, '  '] });
    expect(parseStyleOverrideResponse(raw)).toEqual(['Be concise']);
  });

  test('caps rules at STYLE_OVERRIDE_CAP', () => {
    const rules = Array.from({ length: STYLE_OVERRIDE_CAP + 5 }, (_, i) => `Rule ${i}`);
    const raw = JSON.stringify({ persistent: true, rules });
    expect(parseStyleOverrideResponse(raw)).toHaveLength(STYLE_OVERRIDE_CAP);
  });

  test('contradiction resolution: replaces an old rule when the new one conflicts', () => {
    // Recorded live response for: existing=["Never use em dashes — use commas or periods instead"],
    // instruction="actually bring back em dashes, I like them"
    const raw = '{"persistent": true, "rules": ["Use em dashes for style and emphasis"]}';
    expect(parseStyleOverrideResponse(raw)).toEqual(['Use em dashes for style and emphasis']);
  });
});
