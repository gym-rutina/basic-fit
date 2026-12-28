import { describe, it, expect } from 'vitest';
import { marked } from 'marked';
import { renderAccountGuide } from '../../../scripts/lib/accountGuide.js';

/** account-guide-article AC6 (tech-plan.md) — the D6 cut fails the build rather than shipping repo-only text. */

const DOC = '# Title\n\n<!-- app:omit -->\nEnglish · [Español](a.es.md)\n<!-- /app:omit -->\n\nBody.\n';
const render = (md) => renderAccountGuide(md, marked.parse);

describe('renderAccountGuide', () => {
  it('returns the H1 as title and the rest without the omitted block', () => {
    expect(render(DOC)).toEqual({ title: 'Title', html: '<p>Body.</p>\n' });
  });

  it('handles CRLF checkouts the same way', () => {
    expect(render(DOC.replace(/\n/g, '\r\n'))).toEqual(render(DOC));
  });

  it.each([
    ['both markers are missing', DOC.replace(/<!-- \/?app:omit -->\n/g, '')],
    ['the closing marker is missing', DOC.replace('<!-- /app:omit -->\n', '')],
    ['the opening marker is missing', DOC.replace('<!-- app:omit -->\n', '')],
  ])('throws when %s', (_case, md) => {
    expect(() => render(md)).toThrow(/app:omit/);
  });

  it('throws without an H1', () => {
    expect(() => render(DOC.replace('# Title\n', ''))).toThrow(/H1|title/i);
  });

  it('throws when a .md link survives the cut', () => {
    expect(() => render(`${DOC}\n[more](other.md)\n`)).toThrow(/\.md/);
  });
});
