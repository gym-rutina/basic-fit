// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * tech-debt-cleanup Gate E (audit F29). The rutina schema is shipped to users
 * as a downloadable file and pasted into LLM chats, so its `description`
 * strings are read by people and models. One of them pointed at
 * `docs/llm-rutina-prompt.md`, a file that does not exist. Every repo path a
 * description mentions must resolve.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'schema', 'rutina.schema.json'), 'utf8'));

function descriptions(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => descriptions(n, out));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'description' && typeof v === 'string') out.push(v);
      else descriptions(v, out);
    }
  }
  return out;
}

describe('rutina.schema.json descriptions', () => {
  const mentioned = [
    ...new Set(
      descriptions(schema).flatMap((d) => d.match(/\b(?:docs|data|scripts)\/[\w./-]+\.[A-Za-z]\w*/g) ?? []),
    ),
  ];

  it('mentions at least one repo path (the guard is not vacuous)', () => {
    expect(mentioned.length).toBeGreaterThan(0);
  });

  it.each(mentioned)('the path %s mentioned in a description exists', (rel) => {
    expect(fs.existsSync(path.join(ROOT, rel))).toBe(true);
  });
});
