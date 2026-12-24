import createDOMPurify from 'dompurify';
import { marked } from 'marked';

// Own instance, so the hook below can't affect other DOMPurify users (jsPDF).
const purifier = createDOMPurify(window);

// Only what the editor and markdown produce. No class, and no style beyond
// text-align: either would let a document cover the page with a fake screen.
const CONFIG = {
  ALLOWED_TAGS: [
    'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'b', 'em', 'i', 'u', 's', 'del', 'code', 'pre',
    'ul', 'ol', 'li', 'blockquote', 'a',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
  ],
  ALLOWED_ATTR: ['href', 'title', 'start', 'style'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

purifier.addHook('afterSanitizeAttributes', (node) => {
  if (!node.hasAttribute?.('style')) return;
  const align = node.style.textAlign;
  node.removeAttribute('style');
  if (align) node.style.textAlign = align;
});

/** Turn untrusted document content (markdown or editor HTML) into safe HTML. */
export function renderDocument(content) {
  return purifier.sanitize(marked.parse(content), CONFIG);
}
